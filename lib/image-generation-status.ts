import { resumeModeratedOutput, readModeratedTask } from '@/lib/content-moderation-output';
import {
  claimImageProviderPoll,
  findImageGenerationByUuid,
  findStaleProcessingImageGenerationsForUser,
  ImageGenerationStatus,
} from "@/models/image-generation";
import { getSupabaseClient, getTableName } from "@/models/db";
import {
  queryGrsaiImageTask,
  queryKieImageTask,
} from "@/lib/image-provider-adapters";
import {
  handleGrsaiFailure,
  handleKieFailure,
  requestParamsFromRecord,
  startKieFallback,
} from "@/lib/grsai-kie-image-fallback";
import {
  completeImageGenerationFromProvider,
  failImageGenerationAndRefundOnce,
  reconcileImageGenerationRefund,
} from "@/lib/image-generation-finalizer";
import { ImageGeneration } from "@/types/image-generation";
import {
  isRoutedImageGeneration,
  syncRoutedImageGenerationStatus,
} from "@/lib/routed-image-generation";

const POLL_LEASE_MS = 120_000;
const NORMAL_POLL_INTERVAL_MS = 3_000;
const MAX_POLL_BACKOFF_MS = 60_000;
// A GRS-AI task that has already been accepted gets an 80 second user-facing
// window. It then falls back to KIE instead of issuing another GRS-AI task.
const GRSAI_ATTEMPT_TIMEOUT_MS = 80_000;
const KIE_ATTEMPT_TIMEOUT_MS = 10 * 60_000;
const KIE_START_TIMEOUT_MS = 15 * 60_000;
const GRSAI_RETRY_CLAIM_TIMEOUT_MS = 2 * 60_000;

function nextPollAt(delayMs: number) {
  return new Date(Date.now() + delayMs).toISOString();
}

function ageMs(value?: string) {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? Date.now() - timestamp : 0;
}

function currentProvider(record: ImageGeneration) {
  return record.actual_provider || record.provider || "kie";
}

async function updatePollResult(input: {
  record: ImageGeneration;
  externalTaskId: string;
  providerState: string;
  failed: boolean;
  error?: unknown;
}) {
  const failures = input.failed ? (input.record.provider_poll_failures || 0) + 1 : 0;
  const delay = input.failed
    ? Math.min(NORMAL_POLL_INTERVAL_MS * 2 ** Math.min(failures, 5), MAX_POLL_BACKOFF_MS)
    : NORMAL_POLL_INTERVAL_MS;
  const update: Record<string, unknown> = {
    provider_last_state: input.providerState,
    provider_poll_failures: failures,
    provider_next_poll_at: nextPollAt(delay),
    updated_at: new Date().toISOString(),
  };
  if (input.error) {
    update.provider_error_code = "provider_poll_failed";
    update.provider_error_message =
      input.error instanceof Error ? input.error.message.slice(0, 1000) : String(input.error).slice(0, 1000);
    update.provider_error_stage = `${currentProvider(input.record)}_polling`;
    update.provider_error_at = new Date().toISOString();
  }

  await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update(update)
    .eq("uuid", input.record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("active_attempt_no", input.record.active_attempt_no || 1)
    .eq("active_external_task_id", input.externalTaskId);
}

async function handleStartingWithoutTask(record: ImageGeneration) {
  if (
    currentProvider(record) === "kie" &&
    record.fallback_status === "starting" &&
    ageMs(record.fallback_started_at) > KIE_START_TIMEOUT_MS
  ) {
    await failImageGenerationAndRefundOnce({
      record,
      errorCode: "generation_timeout_refunded",
      providerCode: "kie_fallback_create_timeout",
      providerMessage: "KIE fallback create outcome remained unknown",
      stage: "kie_fallback_start_timeout",
      provider: "kie",
      attemptNo: record.active_attempt_no || 1,
      fallbackExhausted: true,
    });
    return findImageGenerationByUuid(record.uuid);
  }

  if (
    currentProvider(record) === "grsai" &&
    ageMs(record.grsai_retry_claimed_at || record.active_attempt_started_at) >
      GRSAI_RETRY_CLAIM_TIMEOUT_MS
  ) {
    return startKieFallback({
      record,
      failedExternalTaskId: undefined,
      code: "grsai_retry_create_outcome_unknown",
      message: "GRS-AI retry claim expired without a task id",
      source: "polling",
      allowEarly: true,
    });
  }
  return record;
}

async function handleAttemptTimeout(record: ImageGeneration, externalTaskId: string) {
  const provider = currentProvider(record);
  const attemptAge = ageMs(record.active_attempt_started_at);
  if (provider === "grsai" && attemptAge > GRSAI_ATTEMPT_TIMEOUT_MS) {
    return handleGrsaiFailure({
      record,
      failedExternalTaskId: externalTaskId,
      code: "processing_timeout",
      message: "GRS-AI generation exceeded the processing timeout",
      source: "polling",
    });
  }
  if (provider === "kie" && attemptAge > KIE_ATTEMPT_TIMEOUT_MS) {
    return handleKieFailure({
      record,
      externalTaskId,
      status: {
        status: "failed",
        rawState: "processing_timeout",
        code: "timeout",
        message: "KIE generation exceeded the processing timeout",
      },
      source: "polling",
    });
  }
  return undefined;
}

export async function syncImageGenerationStatus(
  initialRecord: ImageGeneration
): Promise<ImageGeneration> {
  if (initialRecord.request_params?.hubModel) return (await import("@/lib/image-hub")).syncImageHub(initialRecord);
  if (initialRecord.request_params?.runtime === "face-swap-v1") {
    const { syncFaceSwap } = await import("@/lib/face-swap/runtime");
    return syncFaceSwap(initialRecord);
  }
  if (initialRecord.request_params?.runtime === "selected-image-v1") {
    const { syncSelectedImage } = await import("@/lib/selected-image/runtime");
    return syncSelectedImage(initialRecord);
  }
  if (initialRecord.status === ImageGenerationStatus.Moderating) {
    await resumeModeratedOutput(initialRecord.uuid);
    return await readModeratedTask('image',initialRecord.uuid);
  }
  if (isRoutedImageGeneration(initialRecord)) {
    return syncRoutedImageGenerationStatus(initialRecord);
  }
  if (initialRecord.status === ImageGenerationStatus.Failed) {
    if (
      initialRecord.refund_status === "pending" ||
      initialRecord.refund_status === "failed"
    ) {
      await reconcileImageGenerationRefund(initialRecord);
      return (await findImageGenerationByUuid(initialRecord.uuid)) || initialRecord;
    }
    return initialRecord;
  }
  if (initialRecord.status === ImageGenerationStatus.Completed) return initialRecord;

  const initialProvider = currentProvider(initialRecord);
  if (initialProvider !== "grsai" && initialProvider !== "kie") {
    return initialRecord;
  }

  const externalTaskId =
    initialRecord.active_external_task_id ||
    (currentProvider(initialRecord) === "grsai"
      ? initialRecord.grsai_task_id
      : initialRecord.kie_task_id);
  if (!externalTaskId) {
    return (await handleStartingWithoutTask(initialRecord)) || initialRecord;
  }

  const timedOut = await handleAttemptTimeout(initialRecord, externalTaskId);
  if (timedOut) return timedOut;

  const claimed = await claimImageProviderPoll({
    generationUuid: initialRecord.uuid,
    attemptNo: initialRecord.active_attempt_no || 1,
    externalTaskId,
    leaseUntil: nextPollAt(POLL_LEASE_MS),
  });
  if (!claimed) {
    return (await findImageGenerationByUuid(initialRecord.uuid)) || initialRecord;
  }

  const provider = currentProvider(claimed);
  try {
    const status =
      provider === "grsai"
        ? await queryGrsaiImageTask(externalTaskId)
        : await queryKieImageTask(externalTaskId);

    if (status.status === "processing") {
      await updatePollResult({
        record: claimed,
        externalTaskId,
        providerState: status.rawState,
        failed: false,
      });
      return (await findImageGenerationByUuid(claimed.uuid)) || claimed;
    }

    if (status.status === "succeeded") {
      const params = requestParamsFromRecord(claimed);
      const completed = await completeImageGenerationFromProvider({
        record: claimed,
        provider: provider === "grsai" ? "grsai" : "kie",
        model:
          claimed.actual_model ||
          (provider === "grsai" ? params.grsaiModel : params.kieFallbackModel),
        attemptNo: claimed.active_attempt_no || 1,
        externalTaskId,
        originalUrl: status.resultUrl,
        costTime: status.costTime,
        source: "polling",
      });
      return completed.record || claimed;
    }

    if (provider === "grsai") {
      return (
        (await handleGrsaiFailure({
          record: claimed,
          failedExternalTaskId: externalTaskId,
          code: status.code,
          message: status.message,
          source: "polling",
        })) || claimed
      );
    }
    return (
      (await handleKieFailure({
        record: claimed,
        externalTaskId,
        status,
        source: "polling",
      })) || claimed
    );
  } catch (error) {
    await updatePollResult({
      record: claimed,
      externalTaskId,
      providerState: claimed.provider_last_state || "query_failed",
      failed: true,
      error,
    });
    return (await findImageGenerationByUuid(claimed.uuid)) || claimed;
  }
}

export async function reconcileStaleUserImageGenerations(
  userUuid: string,
  options?: { minAgeMs?: number; limit?: number }
): Promise<number> {
  if (!userUuid) return 0;
  const minAgeMs = options?.minAgeMs ?? 3 * 60_000;
  const limit = options?.limit ?? 3;
  let reconciled = 0;

  try {
    const olderThanIso = new Date(Date.now() - minAgeMs).toISOString();
    const staleRecords = await findStaleProcessingImageGenerationsForUser(
      userUuid,
      olderThanIso,
      limit
    );
    for (const record of staleRecords) {
      try {
        await syncImageGenerationStatus(record);
        reconciled++;
      } catch (error) {
        console.warn(
          "[reconcileStaleUserImageGenerations] sync failed:",
          record.uuid,
          error
        );
      }
    }
  } catch (error) {
    console.warn(
      "[reconcileStaleUserImageGenerations] query failed:",
      userUuid,
      error
    );
  }

  return reconciled;
}

export function imageGenerationStatusView(record: ImageGeneration) {
  const routed = isRoutedImageGeneration(record);
  return {
    generation_id: record.uuid,
    task_id: routed
      ? undefined
      : record.active_external_task_id ||
        (currentProvider(record) === "grsai"
          ? record.grsai_task_id
          : record.kie_task_id),
    status: record.status,
    generated_image_url: record.generated_image_url,
    error_message: record.error_message,
    error_code:
      record.status === ImageGenerationStatus.Failed
        ? record.error_message || "generation_failed_refunded"
        : undefined,
    retry_count: routed ? undefined : record.grsai_retry_count || 0,
    created_at: record.created_at,
    updated_at: record.updated_at,
    cost_time: record.cost_time,
    provider: routed ? undefined : record.provider,
    model: routed ? undefined : record.model,
    actual_provider: routed ? undefined : record.actual_provider || record.provider,
    actual_model: routed ? undefined : record.actual_model || record.model,
    active_attempt_no: routed ? undefined : record.active_attempt_no || 1,
    fallback_status: routed ? undefined : record.fallback_status || "none",
    refund_status: record.refund_status || "none",
  };
}
