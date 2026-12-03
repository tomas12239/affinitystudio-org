// Compatibility facade for callers that still import the original KIE image
// retry/refund helper. The implementation now converges on the shared
// single-parent fallback coordinator/finalizer.
import { handleKieFailure } from "@/lib/grsai-kie-image-fallback";
import { failImageGenerationAndRefundOnce } from "@/lib/image-generation-finalizer";
import { ImageGeneration } from "@/types/image-generation";

export const KIE_IMAGE_ERROR_CODES = {
  timeout: "generation_timeout_refunded",
  policy: "generation_policy_refunded",
  imageFormat: "generation_image_format_refunded",
  failed: "generation_failed_refunded",
} as const;

type KieFailureInput = {
  code?: unknown;
  message?: unknown;
  costTime?: number;
  stage?: string;
};

function text(value: unknown) {
  return value === undefined || value === null ? "" : String(value);
}

function failureKind(code?: unknown, message?: unknown) {
  const normalized = `${text(code)} ${text(message)}`.toLowerCase();
  if (/policy|prohibited|violate|sensitive|flagged|nsfw/.test(normalized)) {
    return "policy";
  }
  if (/image format|invalid image|format is incorrect/.test(normalized)) {
    return "image_format";
  }
  if (
    /timeout|rate.?limit|temporar|unavailable|internal|try again/.test(normalized) ||
    ["408", "429", "455", "500", "501", "502", "503", "504"].includes(
      text(code)
    )
  ) {
    return "transient";
  }
  return "provider_failure";
}

export function getKieImageRetryCount(errorMessage?: string | null) {
  const match = errorMessage?.match(/\[kie-image-auto-retry:(\d+)\]/);
  return match ? Number.parseInt(match[1], 10) || 0 : 0;
}

export function isKieImageFailureState(state?: string | null) {
  return state === "fail" || state === "failed";
}

export function getKieImageClientErrorCode(code?: unknown, message?: unknown) {
  const kind = failureKind(code, message);
  if (kind === "policy") return KIE_IMAGE_ERROR_CODES.policy;
  if (kind === "image_format") return KIE_IMAGE_ERROR_CODES.imageFormat;
  if (kind === "transient") return KIE_IMAGE_ERROR_CODES.timeout;
  return KIE_IMAGE_ERROR_CODES.failed;
}

export async function markKieImageGenerationFailedAndRefund(
  record: ImageGeneration,
  failure: KieFailureInput
) {
  const errorCode = getKieImageClientErrorCode(failure.code, failure.message);
  const result = await failImageGenerationAndRefundOnce({
    record,
    errorCode,
    providerCode: failure.code,
    providerMessage: text(failure.message) || "KIE generation failed",
    stage: failure.stage || "kie_image_generation",
    provider: "kie",
    attemptNo: record.active_attempt_no || 1,
    externalTaskId: record.active_external_task_id || record.kie_task_id,
    fallbackExhausted: record.provider === "grsai",
  });
  return { final: true, refunded: result.refunded, errorCode };
}

export async function retryOrFailKieImageGeneration(
  record: ImageGeneration,
  failure: KieFailureInput
) {
  const externalTaskId =
    record.active_external_task_id || record.kie_task_id || "";
  if (!externalTaskId) {
    const final = await markKieImageGenerationFailedAndRefund(record, failure);
    return { retried: false, ...final };
  }

  const updated = await handleKieFailure({
    record,
    externalTaskId,
    status: {
      status: "failed",
      rawState: "failed",
      code: text(failure.code),
      message: text(failure.message) || "KIE generation failed",
      costTime: failure.costTime,
    },
    source: failure.stage?.includes("webhook") ? "webhook" : "polling",
  });
  const retried =
    updated?.status === "processing" &&
    (updated.active_attempt_no || 1) > (record.active_attempt_no || 1);
  return {
    retried,
    final: updated?.status === "failed",
    retryTaskId: retried ? updated?.active_external_task_id : undefined,
    retryCount: getKieImageRetryCount(updated?.error_message),
    errorCode:
      updated?.status === "failed"
        ? updated.error_message || getKieImageClientErrorCode(failure.code, failure.message)
        : undefined,
  };
}
