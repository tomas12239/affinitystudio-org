import {
  attachReplicatePredictionIfActive,
  claimRunwareUpscaylFallback,
  findImageGenerationByUuid,
  markRunwareFallbackProcessing,
  updateImageGeneration,
} from "@/models/image-generation";
import { failImageGenerationAndRefundOnce } from "@/lib/image-generation-finalizer";
import {
  createUpscaylPrediction,
  ReplicateUpscaylError,
  UPSCAYL_MODEL,
  UPSCAYL_MODEL_VERSION,
} from "@/lib/upscayl-provider";
import type { UpscaylScale } from "@/lib/upscayl-limits";
import type { ImageGeneration } from "@/types/image-generation";

export async function startRunwareUpscaylFallback(input: {
  generation: ImageGeneration;
  failedTaskId?: string;
  reason: unknown;
  webhookBaseUrl: string;
  source: "submission" | "polling" | "webhook";
}) {
  if (input.generation.actual_provider !== "runware") return false;
  const scale = input.generation.request_params?.upscaleScale as UpscaylScale | undefined;
  const imageUrl = input.generation.original_image_url;
  if (!imageUrl || (scale !== 2 && scale !== 4)) return false;
  const claimed = await claimRunwareUpscaylFallback({
    generationUuid: input.generation.uuid,
    failedTaskId: input.failedTaskId,
    reason: String(input.reason || "Runware upscale failed"),
    replicateModel: `${UPSCAYL_MODEL}:${UPSCAYL_MODEL_VERSION}`,
  });
  if (!claimed) return true; // A callback or poll already claimed the one fallback.

  try {
    const prediction = await createUpscaylPrediction({
      imageUrl,
      scale,
      faceEnhance: false,
      generationId: claimed.uuid,
      webhookBaseUrl: input.webhookBaseUrl,
    });
    const attached = await attachReplicatePredictionIfActive(claimed.uuid, prediction.id);
    if (!attached) {
      // Replicate accepted the task. Its signed webhook can still attach it.
      console.error("[Upscayl] fallback prediction attach deferred", {
        generationId: claimed.uuid,
        predictionId: prediction.id,
      });
      return true;
    }
    await markRunwareFallbackProcessing(claimed.uuid);
  } catch (error) {
    if (error instanceof ReplicateUpscaylError && error.outcomeUnknown) {
      await updateImageGeneration(claimed.uuid, {
        provider_last_state: "fallback_create_outcome_unknown",
        provider_error_code: "provider_outcome_unknown",
        provider_error_message: error.message.slice(0, 1000),
        provider_error_stage: "replicate_fallback_create",
        provider_error_at: new Date().toISOString(),
      });
      return true;
    }
    await updateImageGeneration(claimed.uuid, { fallback_status: "exhausted" });
    await failImageGenerationAndRefundOnce({
      record: (await findImageGenerationByUuid(claimed.uuid)) || claimed,
      errorCode: "upscayl_fallback_create_failed",
      providerCode: error instanceof ReplicateUpscaylError ? error.status : "fallback_create_failed",
      providerMessage: error instanceof Error ? error.message : String(error),
      stage: "replicate_fallback_create",
      provider: "replicate",
      attemptNo: 2,
    });
  }
  return true;
}
