import { syncImageHub } from "@/lib/image-hub";
import { NextRequest, NextResponse } from "next/server";
import { resumeModeratedOutput, readModeratedTask } from '@/lib/content-moderation-output';
import {
  finalizeUpscaylGeneration,
  getUpscaylPrediction,
  retryUpscaylPrediction,
  UPSCAYL_MODEL,
  UPSCAYL_PROVIDER,
} from "@/lib/upscayl-provider";
import {
  claimImageProviderPoll,
  findImageGenerationByUuid,
  ImageGenerationStatus,
  releaseReplicateImageFinalization,
  updateImageGeneration,
} from "@/models/image-generation";
import {
  failImageGenerationAndRefundOnce,
  reconcileImageGenerationRefund,
} from "@/lib/image-generation-finalizer";
import { getUserUuid } from "@/services/user";
import type { ImageGeneration } from "@/types/image-generation";
import { getRunwareUpscaylPrediction, getRunwareUpscaleTaskDetails } from "@/lib/runware-upscayl";
import { shouldWaitForRunwareTaskRegistration } from "@/lib/runware-retry-policy";
import { startRunwareUpscaylFallback } from "@/lib/runware-upscayl-fallback";

export const runtime = "nodejs";

const PREDICTION_ATTACH_GRACE_MS = 120_000;
const PREDICTION_TIMEOUT_MS = 10 * 60_000;
const FINALIZATION_STALE_MS = 90_000;
const POLL_LEASE_MS = 15_000;

function ageMs(value?: string) {
  if (!value) return 0;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? Date.now() - timestamp : 0;
}

async function statusResponse(record: ImageGeneration) {
  if (
    record.status === ImageGenerationStatus.Completed &&
    record.generated_image_url
  ) {
    return NextResponse.json({
      success: true,
      status: "completed",
      image: record.generated_image_url,
      generation_id: record.uuid,
    });
  }

  if (record.status === ImageGenerationStatus.Failed) {
    const refund = await reconcileImageGenerationRefund(record);
    return NextResponse.json({
      success: false,
      status: "failed",
      error: record.error_message || "upscayl_failed",
      code: record.provider_error_code || "provider_failed",
      confirmed_failure: true,
      refunded: refund.refunded,
      generation_id: record.uuid,
    });
  }

  return NextResponse.json({
    success: true,
    status: "processing",
    generation_id: record.uuid,
    provider_state: record.provider_last_state || "processing",
  });
}

async function failAndRespond(input: {
  record: ImageGeneration;
  predictionId?: string;
  code: string;
  message: string;
  source: "polling" | "webhook";
}) {
  const refund = await failImageGenerationAndRefundOnce({
    record: input.record,
    errorCode: input.code,
    providerCode: input.code,
    providerMessage: input.message,
    stage: `replicate_${input.source}`,
    provider: "replicate",
    attemptNo: input.record.active_attempt_no || 1,
    externalTaskId: input.predictionId,
    event: {
      attemptNo: input.record.active_attempt_no || 1,
      role:
        (input.record.active_attempt_no || 1) > 1 ? "retry" : "primary",
      provider: "replicate",
      model: input.record.actual_model || UPSCAYL_MODEL,
      externalTaskId: input.predictionId,
      event: "upscayl_failed",
      status: "failed",
      outcome: "rejected",
      trigger:
        input.source === "webhook" ? "provider_webhook" : "provider_poll",
      source: input.source,
      errorCode: input.code,
      errorMessage: input.message,
      occurredAt: new Date().toISOString(),
    },
  });
  return NextResponse.json({
    success: false,
    status: "failed",
    error: input.message,
    code: input.code,
    confirmed_failure: true,
    refunded: refund.refunded,
    generation_id: input.record.uuid,
  });
}

export async function GET(req: NextRequest) {
  const userUuid = await getUserUuid();
  if (!userUuid) {
    return NextResponse.json(
      { success: false, error: "authentication_required" },
      { status: 401 },
    );
  }

  try {
    const generationId = req.nextUrl.searchParams.get("generation_id") || "";
    if (!generationId) {
      return NextResponse.json(
        { success: false, error: "missing_generation_id" },
        { status: 400 },
      );
    }

    let record = await findImageGenerationByUuid(generationId);
    if (!record) {
      return NextResponse.json(
        { success: false, error: "generation_not_found" },
        { status: 404 },
      );
    }
    if (record.user_uuid !== userUuid) {
      return NextResponse.json(
        { success: false, error: "forbidden" },
        { status: 403 },
      );
    }
    if (
      !([UPSCAYL_PROVIDER, "runware"].includes(record.actual_provider || "") || (record.actual_provider === "gatehub" && record.request_params?.hubModel === "phototea-upscayl")) ||
      record.model !== UPSCAYL_MODEL
    ) {
      return NextResponse.json(
        { success: false, error: "invalid_generation_type" },
        { status: 400 },
      );
    }
    if (record.request_params?.hubModel) return statusResponse(await syncImageHub(record));
    if (
      record.status === ImageGenerationStatus.Completed ||
      record.status === ImageGenerationStatus.Failed
    ) {
      return statusResponse(record);
    }
    if (record.status === ImageGenerationStatus.Moderating) {
      await resumeModeratedOutput(record.uuid);
      return statusResponse(await readModeratedTask('image',record.uuid));
    }

    if (
      record.provider_last_state === "finalizing" &&
      ageMs(record.updated_at) < FINALIZATION_STALE_MS
    ) {
      return statusResponse(record);
    }
    if (
      record.provider_last_state === "finalizing" &&
      ageMs(record.updated_at) >= FINALIZATION_STALE_MS &&
      record.active_external_task_id
    ) {
      await releaseReplicateImageFinalization({
        generationUuid: record.uuid,
        predictionId: record.active_external_task_id,
        error: "stale_finalization_released",
        provider: record.actual_provider === "runware" ? "runware" : "replicate",
      });
      record = (await findImageGenerationByUuid(record.uuid)) || record;
    }

    const predictionId = record.actual_provider === "runware"
      ? record.active_external_task_id
      : record.replicate_prediction_id || record.active_external_task_id;
    if (!predictionId) {
      if (
        ageMs(record.active_attempt_started_at || record.created_at) >
        PREDICTION_ATTACH_GRACE_MS
      ) {
        if (record.actual_provider === "runware") {
          await startRunwareUpscaylFallback({ generation: record, reason: "provider_task_missing", webhookBaseUrl: process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin, source: "polling" });
          return statusResponse((await findImageGenerationByUuid(record.uuid)) || record);
        }
        return failAndRespond({
          record,
          code: "provider_task_missing",
          message: "Upscale task could not be confirmed",
          source: "polling",
        });
      }
      return statusResponse(record);
    }

    if (
      ageMs(record.active_attempt_started_at || record.created_at) >
      PREDICTION_TIMEOUT_MS
    ) {
      if (record.actual_provider === "runware") {
        // A slow accepted task may still complete; only a confirmed provider failure triggers fallback.
        return statusResponse(record);
      }
      return failAndRespond({
        record,
        predictionId,
        code: "provider_timeout",
        message: "Upscale task timed out",
        source: "polling",
      });
    }

    const claimed = await claimImageProviderPoll({
      generationUuid: record.uuid,
      attemptNo: record.active_attempt_no || 1,
      externalTaskId: predictionId,
      leaseUntil: new Date(Date.now() + POLL_LEASE_MS).toISOString(),
    });
    if (!claimed) {
      return statusResponse(
        (await findImageGenerationByUuid(record.uuid)) || record,
      );
    }

    try {
      let prediction = claimed.actual_provider === "runware"
        ? await getRunwareUpscaylPrediction(predictionId)
        : await getUpscaylPrediction(predictionId);
      const runwareCode = "code" in prediction && typeof prediction.code === "string" ? prediction.code : undefined;
      if (claimed.actual_provider === "runware" && runwareCode === "taskNotFound") {
        if (shouldWaitForRunwareTaskRegistration(runwareCode, claimed.active_attempt_started_at || claimed.created_at, Date.now())) {
          return statusResponse(claimed);
        }
        const details = await getRunwareUpscaleTaskDetails(predictionId);
        if (!details) {
          await startRunwareUpscaylFallback({ generation: claimed, failedTaskId: predictionId, reason: "runware_task_not_found", webhookBaseUrl: process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin, source: "polling" });
          return statusResponse((await findImageGenerationByUuid(claimed.uuid)) || claimed);
        }
        prediction = details;
      }
      if (prediction.status === "succeeded" && prediction.output) {
        const finalized = await finalizeUpscaylGeneration({
          generation: claimed,
          prediction,
          source: "polling",
        });
        if (finalized.status === "completed") {
          return NextResponse.json({
            success: true,
            status: "completed",
            image: finalized.image,
            generation_id: claimed.uuid,
          });
        }
      } else if (
        prediction.status === "failed" ||
        prediction.status === "canceled"
      ) {
        if (claimed.actual_provider === "runware") {
          await startRunwareUpscaylFallback({ generation: claimed, failedTaskId: predictionId, reason: prediction.error || prediction.status, webhookBaseUrl: process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin, source: "polling" });
          return statusResponse((await findImageGenerationByUuid(claimed.uuid)) || claimed);
        }
        if (prediction.status === "failed") {
          const retried = await retryUpscaylPrediction({
            generation: claimed,
            prediction,
            webhookBaseUrl:
              process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin,
            source: "polling",
          });
          if (retried.handled) {
            return statusResponse(
              retried.record ||
                (await findImageGenerationByUuid(claimed.uuid)) ||
                claimed,
            );
          }
        }
        return failAndRespond({
          record: claimed,
          predictionId,
          code:
            prediction.status === "canceled"
              ? "provider_canceled"
              : "provider_failed",
          message:
            typeof prediction.error === "string"
              ? prediction.error
              : `Upscale task ${prediction.status}`,
          source: "polling",
        });
      }

      await updateImageGeneration(claimed.uuid, {
        provider_last_state: prediction.status || "processing",
        provider_poll_failures: 0,
        provider_next_poll_at: new Date(Date.now() + 3_000).toISOString(),
      });
    } catch (error) {
      await updateImageGeneration(claimed.uuid, {
        provider_last_state: "query_failed",
        provider_poll_failures: (claimed.provider_poll_failures || 0) + 1,
        provider_next_poll_at: new Date(Date.now() + 10_000).toISOString(),
        provider_error_code: "provider_poll_failed",
        provider_error_message:
          error instanceof Error ? error.message.slice(0, 1000) : String(error),
        provider_error_stage: `${claimed.actual_provider || "replicate"}_polling`,
        provider_error_at: new Date().toISOString(),
      });
    }

    return statusResponse(
      (await findImageGenerationByUuid(claimed.uuid)) || claimed,
    );
  } catch (error) {
    console.error("[Upscayl] status failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      {
        success: false,
        status: "processing",
        error: "status_temporarily_unavailable",
        confirmed_failure: false,
      },
      { status: 503 },
    );
  }
}
