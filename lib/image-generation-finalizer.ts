import {
  appendImageProviderAttemptEvent,
  findImageGenerationByUuid,
  ImageGenerationStatus,
  updateImageGeneration,
} from "@/models/image-generation";
import { findCreditByTransNo } from "@/models/credit";
import { getSupabaseClient, getTableName } from "@/models/db";
import { downloadAndUploadToR2 } from "@/lib/image-generation-common";
import {
  CreditsAmount,
  CreditsTransType,
  increaseCredits,
} from "@/services/credit";
import { getOneYearLaterTimestr } from "@/lib/time";
import {
  ImageGeneration,
  ImageProviderAttemptEvent,
} from "@/types/image-generation";

const LOG_PREFIX = "[ImageGenerationFinalizer]";

function truncate(value: unknown, maxLength = 1000) {
  const text =
    value instanceof Error
      ? value.message
      : value === undefined || value === null
        ? ""
        : String(value);
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function refundTransactionNo(generationUuid: string) {
  return `image-refund:${generationUuid}`;
}

async function writeRefund(record: ImageGeneration) {
  const transNo = refundTransactionNo(record.uuid);
  const existing = await findCreditByTransNo(transNo).catch(() => undefined);
  if (!existing) {
    try {
      await increaseCredits({
        user_uuid: record.user_uuid,
        trans_type: CreditsTransType.Refund,
        credits: record.credits_used || CreditsAmount.GenerateCost,
        expired_at: getOneYearLaterTimestr(),
        trans_no: transNo,
      });
    } catch (error) {
      const recovered = await findCreditByTransNo(transNo).catch(() => undefined);
      if (!recovered) throw error;
    }
  }

  await updateImageGeneration(record.uuid, {
    refund_trans_no: transNo,
    refund_status: "succeeded",
    refund_attempted_at: new Date().toISOString(),
    refund_error: null as any,
  });
  return transNo;
}

export async function reconcileImageGenerationRefund(
  recordOrUuid: ImageGeneration | string
) {
  const record =
    typeof recordOrUuid === "string"
      ? await findImageGenerationByUuid(recordOrUuid)
      : recordOrUuid;
  if (!record || record.status !== ImageGenerationStatus.Failed) {
    return { refunded: false };
  }
  if (record.refund_status === "succeeded") return { refunded: true };

  try {
    const transNo = await writeRefund(record);
    console.info(LOG_PREFIX, {
      event: "refund_reconciled",
      generationId: record.uuid,
      refundTransNo: transNo,
    });
    return { refunded: true };
  } catch (error) {
    await updateImageGeneration(record.uuid, {
      refund_status: "failed",
      refund_attempted_at: new Date().toISOString(),
      refund_error: truncate(error),
    }).catch(() => undefined);
    console.error(LOG_PREFIX, {
      event: "refund_reconciliation_failed",
      generationId: record.uuid,
      error: truncate(error),
    });
    return { refunded: false };
  }
}

export async function failImageGenerationAndRefundOnce(input: {
  record: ImageGeneration;
  errorCode: string;
  providerCode?: unknown;
  providerMessage: string;
  stage: string;
  provider?:
    | "wavespeed"
    | "cloudflare"
    | "grsai"
    | "kie"
    | "replicate"
    | "evolink"
    | "siray"
    | "runware"
    | "fal";
  attemptNo?: number;
  externalTaskId?: string;
  fallbackExhausted?: boolean;
  event?: ImageProviderAttemptEvent;
}) {
  const now = new Date().toISOString();
  const transNo = refundTransactionNo(input.record.uuid);
  const update = {
    status: ImageGenerationStatus.Failed,
    error_message: input.errorCode,
    refund_status: "pending",
    refund_trans_no: transNo,
    provider_error_code: truncate(input.providerCode || input.errorCode, 255),
    provider_error_message: truncate(input.providerMessage),
    provider_error_stage: truncate(input.stage, 255),
    provider_error_at: now,
    provider_next_poll_at: null,
    ...(input.fallbackExhausted ? { fallback_status: "exhausted" } : {}),
    updated_at: now,
  };

  let query = getSupabaseClient()
    .from(getTableName("image_generations"))
    .update(update)
    .eq("uuid", input.record.uuid)
    .eq("status", ImageGenerationStatus.Processing);
  if (input.provider) query = query.eq("actual_provider", input.provider);
  if (input.attemptNo !== undefined) {
    query = query.eq("active_attempt_no", input.attemptNo);
  }
  if (input.externalTaskId) {
    query = query.eq("active_external_task_id", input.externalTaskId);
  }

  const { data, error } = await query.select("*");
  if (error) throw error;
  const claimed = data?.[0] as ImageGeneration | undefined;
  if (!claimed) {
    const latest = await findImageGenerationByUuid(input.record.uuid);
    if (latest?.status === ImageGenerationStatus.Failed) {
      return reconcileImageGenerationRefund(latest);
    }
    return { refunded: false, stale: true };
  }

  if (input.event) {
    await appendImageProviderAttemptEvent(claimed.uuid, input.event).catch(
      (eventError) =>
        console.error(LOG_PREFIX, {
          event: "final_failure_event_append_failed",
          generationId: claimed.uuid,
          error: truncate(eventError),
        })
    );
  }

  try {
    const writtenTransNo = await writeRefund(claimed);
    console.warn(LOG_PREFIX, {
      event: "generation_failed_refunded",
      generationId: claimed.uuid,
      refundTransNo: writtenTransNo,
      errorCode: input.errorCode,
    });
    return { refunded: true };
  } catch (refundError) {
    await updateImageGeneration(claimed.uuid, {
      refund_status: "failed",
      refund_attempted_at: new Date().toISOString(),
      refund_error: truncate(refundError),
    }).catch(() => undefined);
    console.error(LOG_PREFIX, {
      event: "generation_refund_failed",
      generationId: claimed.uuid,
      error: truncate(refundError),
    });
    return { refunded: false };
  }
}

export async function completeImageGenerationFromProvider(input: {
  record: ImageGeneration;
  provider: "grsai" | "kie";
  model: string;
  attemptNo: number;
  externalTaskId: string;
  originalUrl: string;
  costTime?: number;
  source: "polling" | "webhook";
}) {
  const { gateImageOutput, readModeratedTask } = await import('@/lib/content-moderation-output');
  if (await gateImageOutput(input.record, input.originalUrl, input.externalTaskId)) {
    return {completed:false,record:await readModeratedTask('image',input.record.uuid)};
  }
  const now = new Date().toISOString();
  const providerUrlField =
    input.provider === "kie" ? "kie_original_url" : "grsai_original_url";

  // Claim the terminal state before copying to R2. A duplicate callback/poll
  // then sees completed and cannot perform a second delivery side effect.
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      status: ImageGenerationStatus.Completed,
      generated_image_url: input.originalUrl,
      [providerUrlField]: input.originalUrl,
      actual_provider: input.provider,
      actual_model: input.model,
      active_external_task_id: input.externalTaskId,
      active_attempt_no: input.attemptNo,
      fallback_status:
        input.provider === "kie" && input.record.provider === "grsai"
          ? "succeeded"
          : input.record.fallback_status || "none",
      provider_last_state: "succeeded",
      provider_next_poll_at: null,
      provider_poll_failures: 0,
      cost_time: input.costTime,
      error_message: "",
      provider_error_code: "200",
      provider_error_message: "success",
      provider_error_stage: `${input.provider}_${input.source}_completed`,
      provider_error_at: now,
      updated_at: now,
    })
    .eq("uuid", input.record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", input.provider)
    .eq("active_attempt_no", input.attemptNo)
    .eq("active_external_task_id", input.externalTaskId)
    .select("*");
  if (error) throw error;

  const completed = data?.[0] as ImageGeneration | undefined;
  if (!completed) {
    return {
      completed: false,
      record: await findImageGenerationByUuid(input.record.uuid),
    };
  }

  await appendImageProviderAttemptEvent(completed.uuid, {
    attemptNo: input.attemptNo,
    role:
      input.provider === "kie"
        ? "fallback"
        : input.attemptNo === 1
          ? "primary"
          : "retry",
    provider: input.provider,
    model: input.model,
    externalTaskId: input.externalTaskId,
    event: "image_generation_completed",
    status: "succeeded",
    outcome: "accepted",
    trigger: input.source === "webhook" ? "provider_webhook" : "provider_poll",
    source: "finalizer",
    occurredAt: now,
  }).catch(() => undefined);

  try {
    const uploaded = await downloadAndUploadToR2(
      input.originalUrl,
      completed.user_uuid,
      completed.uuid
    );
    if (!uploaded?.url) throw new Error("r2_upload_missing_url");
    await updateImageGeneration(completed.uuid, {
      generated_image_url: uploaded.url,
      r2_url: uploaded.url,
      provider_error_details: {
        provider: input.provider,
        externalTaskId: input.externalTaskId,
        attemptNo: input.attemptNo,
        resultStoredInR2: true,
      },
    });
    return {
      completed: true,
      record:
        (await findImageGenerationByUuid(completed.uuid)) || {
          ...completed,
          generated_image_url: uploaded.url,
          r2_url: uploaded.url,
        },
    };
  } catch (r2Error) {
    await updateImageGeneration(completed.uuid, {
      provider_error_code: "r2_persist_failed",
      provider_error_message: truncate(r2Error),
      provider_error_stage: "result_r2_persist",
      provider_error_at: new Date().toISOString(),
      provider_error_details: {
        provider: input.provider,
        externalTaskId: input.externalTaskId,
        attemptNo: input.attemptNo,
        resultStoredInR2: false,
        sourceUrlPreserved: true,
      },
    }).catch(() => undefined);
    console.error(LOG_PREFIX, {
      event: "r2_persist_failed_source_preserved",
      generationId: completed.uuid,
      error: truncate(r2Error),
    });
    return { completed: true, record: completed };
  }
}
