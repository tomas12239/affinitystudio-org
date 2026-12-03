import {
  assertPublicHttpsWebhookBaseUrl,
  postReplicateCreate,
  readReplicateResponse,
} from "@/lib/replicate-create-safety";
import { getUuid } from "@/lib/hash";
import { newStorage } from "@/lib/storage";
import {
  appendImageProviderAttemptEvent,
  attachReplicatePredictionIfActive,
  claimReplicateImageFinalization,
  claimReplicatePredictionRetry,
  completeReplicateImageFinalization,
  findImageGenerationByUuid,
  releaseReplicateImageFinalization,
  updateImageGeneration,
} from "@/models/image-generation";
import { failImageGenerationAndRefundOnce } from "@/lib/image-generation-finalizer";
import type { ImageGeneration } from "@/types/image-generation";
import type { UpscaylScale } from "@/lib/upscayl-limits";
import { downloadUpscaylOutput } from "@/lib/upscayl-output-download";

export const UPSCAYL_PROVIDER = "replicate";
export const UPSCAYL_MODEL = "nightmareai/real-esrgan";
export const UPSCAYL_MODEL_VERSION =
  process.env.REPLICATE_UPSCAYL_VERSION ||
  "b3ef194191d13140337468c916c2c5b96dd0cb06dffc032a022a31807f6a5ea8";
export const UPSCAYL_LOG_PREFIX = "[Upscayl]";

const PROVIDER_TIMEOUT_MS = 15_000;
const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;
const WEBHOOK_SECRET_CACHE_MS = 6 * 60 * 60 * 1000;

type ReplicateStatus =
  | "starting"
  | "processing"
  | "succeeded"
  | "failed"
  | "canceled";

export type ReplicatePrediction = {
  id: string;
  status: ReplicateStatus;
  output?: unknown;
  error?: unknown;
  metrics?: {
    predict_time?: number;
    total_time?: number;
  };
};

export class ReplicateUpscaylError extends Error {
  outcomeUnknown: boolean;
  status?: number;
  attempts?: number;

  constructor(
    message: string,
    options?: { outcomeUnknown?: boolean; status?: number; attempts?: number },
  ) {
    super(message);
    this.name = "ReplicateUpscaylError";
    this.outcomeUnknown = options?.outcomeUnknown === true;
    this.status = options?.status;
    this.attempts = options?.attempts;
  }
}

export function isRetryableReplicateCreateError(
  error: unknown,
): error is ReplicateUpscaylError & { status: number } {
  return (
    error instanceof ReplicateUpscaylError &&
    !error.outcomeUnknown &&
    typeof error.status === "number" &&
    error.status === 429
  );
}

function predictionErrorText(error: unknown) {
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error || "");
  }
}

export function isRetryableReplicatePredictionFailure(
  prediction: ReplicatePrediction,
) {
  if (prediction.status !== "failed") return false;
  const message = predictionErrorText(prediction.error).toLowerCase();
  return (
    /\b429\b|\b5\d\d\b/.test(message) ||
    /rate.?limit|temporar|timed?.?out|timeout|unavailable|internal|network|connection|overload|try again/.test(
      message,
    )
  );
}

function getReplicateToken() {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) throw new Error("replicate_api_token_missing");
  return token;
}

function configuredStorageHosts() {
  const hosts = new Set<string>();
  for (const value of [
    process.env.STORAGE_DOMAIN,
    process.env.STORAGE_ENDPOINT,
  ]) {
    if (!value) continue;
    try {
      hosts.add(new URL(value).hostname.toLowerCase());
    } catch {
      try {
        hosts.add(new URL(`https://${value}`).hostname.toLowerCase());
      } catch {
        // Invalid storage configuration is handled by the storage layer.
      }
    }
  }
  return hosts;
}

export function assertAllowedUpscaylSourceUrl(value: string) {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("upscayl_source_url_invalid");
  }

  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    !configuredStorageHosts().has(parsed.hostname.toLowerCase())
  ) {
    throw new Error("upscayl_source_url_not_allowed");
  }
}

async function readProviderJson(response: Response) {
  const result = await readReplicateResponse(response, "replicate_query");
  if (result.nonJsonMessage) {
    throw new ReplicateUpscaylError(result.nonJsonMessage, {
      status: response.status,
    });
  }
  return result.payload;
}

export async function createUpscaylPrediction(input: {
  imageUrl: string;
  scale: UpscaylScale;
  faceEnhance: boolean;
  generationId: string;
  webhookBaseUrl: string;
  maxAttempts?: number;
}) {
  const validWebhookBaseUrl = assertPublicHttpsWebhookBaseUrl(
    input.webhookBaseUrl,
  );
  const webhookUrl = new URL(
    "/api/upscayl/webhook/",
    `${validWebhookBaseUrl}/`,
  );
  webhookUrl.searchParams.set("generation_id", input.generationId);

  let result: Awaited<ReturnType<typeof postReplicateCreate>>;
  try {
    result = await postReplicateCreate({
      endpoint: "https://api.replicate.com/v1/predictions",
      headers: {
        Authorization: `Bearer ${getReplicateToken()}`,
        "Content-Type": "application/json",
        Prefer: "respond-async",
        "Cancel-After": "10m",
      },
      body: JSON.stringify({
        version: UPSCAYL_MODEL_VERSION,
        input: {
          image: input.imageUrl,
          scale: input.scale,
          face_enhance: input.faceEnhance,
        },
        webhook: webhookUrl.toString(),
        webhook_events_filter: ["completed"],
      }),
      timeoutMs: PROVIDER_TIMEOUT_MS,
      operation: "upscayl_create",
      generationId: input.generationId,
      existingPredictionId: async () =>
        (await findImageGenerationByUuid(input.generationId))
          ?.replicate_prediction_id || undefined,
      maxAttempts: input.maxAttempts,
    });
  } catch (error) {
    throw new ReplicateUpscaylError(
      error instanceof Error ? error.message : "replicate_create_unavailable",
      { outcomeUnknown: true },
    );
  }

  const payload = result.payload;
  // A prediction ID in an error response still identifies an accepted task.
  if (typeof payload.id === "string" && payload.id) {
    return payload as unknown as ReplicatePrediction;
  }
  if (
    result.status < 200 ||
    result.status >= 300 ||
    typeof payload.id !== "string"
  ) {
    throw new ReplicateUpscaylError(
      result.nonJsonMessage ||
        (typeof payload.detail === "string"
          ? payload.detail
          : typeof payload.error === "string"
            ? payload.error
            : `replicate_create_failed:${result.status}`),
      {
        status: result.status,
        outcomeUnknown: result.status >= 200 && result.status < 300,
        attempts: result.attempts,
      },
    );
  }

  return payload as unknown as ReplicatePrediction;
}

export async function getUpscaylPrediction(predictionId: string) {
  let response: Response;
  try {
    response = await fetch(
      `https://api.replicate.com/v1/predictions/${encodeURIComponent(
        predictionId,
      )}`,
      {
        headers: {
          Authorization: `Bearer ${getReplicateToken()}`,
        },
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      },
    );
  } catch (error) {
    throw new ReplicateUpscaylError(
      error instanceof Error ? error.message : "replicate_status_unavailable",
      { outcomeUnknown: true },
    );
  }

  const payload = await readProviderJson(response);
  if (!response.ok) {
    throw new ReplicateUpscaylError(
      typeof payload.detail === "string"
        ? payload.detail
        : `replicate_status_failed:${response.status}`,
      { outcomeUnknown: response.status >= 500, status: response.status },
    );
  }
  return payload as unknown as ReplicatePrediction;
}

export async function retryUpscaylPrediction(input: {
  generation: ImageGeneration;
  prediction: ReplicatePrediction;
  webhookBaseUrl: string;
  source: "polling" | "webhook";
}) {
  const currentAttemptNo = input.generation.active_attempt_no || 1;
  if (
    currentAttemptNo >= 2 ||
    !isRetryableReplicatePredictionFailure(input.prediction)
  ) {
    return { handled: false as const };
  }

  const failureMessage =
    predictionErrorText(input.prediction.error) ||
    "Replicate prediction failed transiently";
  const claimed = await claimReplicatePredictionRetry({
    generation: input.generation,
    failedPredictionId: input.prediction.id,
    providerErrorMessage: failureMessage,
  });
  if (!claimed) {
    return {
      handled: true as const,
      record:
        (await findImageGenerationByUuid(input.generation.uuid)) ||
        input.generation,
    };
  }

  await appendImageProviderAttemptEvent(claimed.uuid, {
    attemptNo: currentAttemptNo,
    role: currentAttemptNo === 1 ? "primary" : "retry",
    provider: "replicate",
    model: claimed.actual_model || UPSCAYL_MODEL,
    externalTaskId: input.prediction.id,
    event: "upscayl_transient_failure",
    status: "failed",
    outcome: "rejected",
    trigger: "provider_transient_failure",
    source: input.source,
    errorCode: "provider_transient_failure",
    errorMessage: failureMessage.slice(0, 500),
    occurredAt: new Date().toISOString(),
  }).catch(() => undefined);
  await appendImageProviderAttemptEvent(claimed.uuid, {
    attemptNo: currentAttemptNo + 1,
    role: "retry",
    provider: "replicate",
    model: claimed.actual_model || UPSCAYL_MODEL,
    failedExternalTaskId: input.prediction.id,
    event: "upscayl_retry_starting",
    status: "starting",
    trigger: "provider_transient_failure",
    source: input.source,
    occurredAt: new Date().toISOString(),
  }).catch(() => undefined);

  const params = claimed.request_params;
  const imageUrl = params?.publicImageUrls?.[0];
  const scale = params?.upscaleScale as UpscaylScale | undefined;
  if (!imageUrl || !scale) {
    await failImageGenerationAndRefundOnce({
      record: claimed,
      errorCode: "upscayl_retry_params_missing",
      providerCode: "retry_params_missing",
      providerMessage: "Stored Upscayl retry parameters are incomplete",
      stage: "replicate_retry_rebuild",
      provider: "replicate",
      attemptNo: currentAttemptNo + 1,
    });
    return {
      handled: true as const,
      record: (await findImageGenerationByUuid(claimed.uuid)) || claimed,
    };
  }

  try {
    const retriedPrediction = await createUpscaylPrediction({
      imageUrl,
      scale,
      faceEnhance: params.faceEnhance === true,
      generationId: claimed.uuid,
      webhookBaseUrl: input.webhookBaseUrl,
    });
    const attached = await attachReplicatePredictionIfActive(
      claimed.uuid,
      retriedPrediction.id,
    );
    if (!attached) throw new Error("replicate_retry_prediction_conflict");

    await appendImageProviderAttemptEvent(claimed.uuid, {
      attemptNo: currentAttemptNo + 1,
      role: "retry",
      provider: "replicate",
      model: claimed.actual_model || UPSCAYL_MODEL,
      externalTaskId: retriedPrediction.id,
      failedExternalTaskId: input.prediction.id,
      event: "upscayl_retry_created",
      status: "processing",
      outcome: "accepted",
      trigger: "provider_transient_failure",
      source: input.source,
      occurredAt: new Date().toISOString(),
    }).catch(() => undefined);

    return { handled: true as const, record: attached };
  } catch (error) {
    if (error instanceof ReplicateUpscaylError && error.outcomeUnknown) {
      await updateImageGeneration(claimed.uuid, {
        provider_last_state: "retry_create_outcome_unknown",
        provider_error_code: "provider_outcome_unknown",
        provider_error_message: error.message.slice(0, 1000),
        provider_error_stage: "replicate_retry_create",
        provider_error_at: new Date().toISOString(),
      });
      return {
        handled: true as const,
        record: (await findImageGenerationByUuid(claimed.uuid)) || claimed,
      };
    }

    await failImageGenerationAndRefundOnce({
      record: claimed,
      errorCode: "upscayl_retry_create_failed",
      providerCode:
        error instanceof ReplicateUpscaylError
          ? error.status
          : "retry_create_failed",
      providerMessage: error instanceof Error ? error.message : String(error),
      stage: "replicate_retry_create",
      provider: "replicate",
      attemptNo: currentAttemptNo + 1,
      event: {
        attemptNo: currentAttemptNo + 1,
        role: "retry",
        provider: "replicate",
        model: claimed.actual_model || UPSCAYL_MODEL,
        failedExternalTaskId: input.prediction.id,
        event: "upscayl_retry_create_failed",
        status: "failed",
        outcome: "rejected",
        trigger: "provider_transient_failure",
        source: input.source,
        occurredAt: new Date().toISOString(),
      },
    });
    return {
      handled: true as const,
      record: (await findImageGenerationByUuid(claimed.uuid)) || claimed,
    };
  }
}

export function extractUpscaylOutputUrl(output: unknown) {
  if (typeof output === "string" && output.startsWith("https://")) return output;
  if (
    Array.isArray(output) &&
    typeof output[0] === "string" &&
    output[0].startsWith("https://")
  ) {
    return output[0];
  }
  throw new Error("replicate_output_missing");
}

function outputExtension(contentType: string) {
  if (contentType === "image/jpeg") return "jpg";
  if (contentType === "image/webp") return "webp";
  return "png";
}

export async function finalizeUpscaylGeneration(input: {
  generation: ImageGeneration;
  prediction: ReplicatePrediction;
  source: "polling" | "webhook";
}) {
  const provider = input.generation.actual_provider === "runware" ? "runware" : "replicate";
  if (
    input.generation.status === "completed" &&
    input.generation.generated_image_url
  ) {
    return {
      status: "completed" as const,
      image: input.generation.generated_image_url,
    };
  }

  const outputUrl = extractUpscaylOutputUrl(input.prediction.output);
  const claimed = await claimReplicateImageFinalization({
    generationUuid: input.generation.uuid,
    predictionId: input.prediction.id,
    temporaryOutputUrl: outputUrl,
    provider,
  });
  if (!claimed) {
    const latest = await findImageGenerationByUuid(input.generation.uuid);
    if (latest?.status === "completed" && latest.generated_image_url) {
      return { status: "completed" as const, image: latest.generated_image_url };
    }
    return { status: "processing" as const };
  }

  try {
    const { bytes: buffer, contentType } = await downloadUpscaylOutput(
      outputUrl,
      provider === "replicate" ? { Authorization: `Bearer ${getReplicateToken()}` } : {},
    );

    const stored = await newStorage().uploadFile({
      body: buffer,
      key: `generated-images/${claimed.user_uuid}/upscayl-${
        claimed.uuid
      }-${getUuid()}.${outputExtension(contentType)}`,
      contentType,
    });
    if (!stored?.url) throw new Error("upscayl_result_upload_failed");

    const completed = await completeReplicateImageFinalization({
      generationUuid: claimed.uuid,
      predictionId: input.prediction.id,
      storedImageUrl: stored.url,
      provider,
      fallbackSucceeded: provider === "replicate" &&
        (claimed.fallback_status === "starting" || claimed.fallback_status === "processing"),
      costTime: input.prediction.metrics?.total_time
        ? Math.round(input.prediction.metrics.total_time * 1000)
        : undefined,
    });
    if (!completed) throw new Error("upscayl_result_persist_failed");

    await updateImageGeneration(completed.uuid, {
      provider_error_details: {
        provider,
        predictionId: input.prediction.id,
        providerOutputUrl: outputUrl,
        resultStoredInR2: true,
        completionSource: input.source,
      },
    }).catch(() => undefined);

    await appendImageProviderAttemptEvent(completed.uuid, {
      attemptNo: completed.active_attempt_no || 1,
      role: (completed.active_attempt_no || 1) > 1 ? "retry" : "primary",
      provider,
      model: completed.actual_model || UPSCAYL_MODEL,
      externalTaskId: input.prediction.id,
      event: "upscayl_completed",
      status: "succeeded",
      outcome: "accepted",
      trigger:
        input.source === "webhook" ? "provider_webhook" : "provider_poll",
      source: input.source === "webhook" ? "webhook" : "polling",
      occurredAt: new Date().toISOString(),
    }).catch(() => undefined);

    return { status: "completed" as const, image: stored.url };
  } catch (error) {
    await releaseReplicateImageFinalization({
      generationUuid: claimed.uuid,
      predictionId: input.prediction.id,
      error: error instanceof Error ? error.message : String(error),
      provider,
    }).catch(() => undefined);
    throw error;
  }
}

let cachedWebhookSecret:
  | { value: string; expiresAt: number }
  | undefined;

async function getReplicateWebhookSecret() {
  if (
    cachedWebhookSecret &&
    cachedWebhookSecret.expiresAt > Date.now()
  ) {
    return cachedWebhookSecret.value;
  }

  const response = await fetch(
    "https://api.replicate.com/v1/webhooks/default/secret",
    {
      headers: {
        Authorization: `Bearer ${getReplicateToken()}`,
      },
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    },
  );
  const payload = await readProviderJson(response);
  if (
    !response.ok ||
    typeof payload.key !== "string" ||
    !payload.key.startsWith("whsec_")
  ) {
    throw new Error("replicate_webhook_secret_unavailable");
  }

  cachedWebhookSecret = {
    value: payload.key,
    expiresAt: Date.now() + WEBHOOK_SECRET_CACHE_MS,
  };
  return payload.key;
}

function decodeBase64(value: string) {
  return Uint8Array.from(Buffer.from(value, "base64"));
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left[index] ^ right[index];
  }
  return mismatch === 0;
}

export async function verifyReplicateWebhook(input: {
  rawBody: string;
  webhookId: string | null;
  webhookTimestamp: string | null;
  webhookSignature: string | null;
}) {
  if (
    !input.webhookId ||
    !input.webhookTimestamp ||
    !input.webhookSignature
  ) {
    return false;
  }

  const timestamp = Number(input.webhookTimestamp);
  if (
    !Number.isFinite(timestamp) ||
    Math.abs(Date.now() / 1000 - timestamp) > WEBHOOK_TOLERANCE_SECONDS
  ) {
    return false;
  }

  const secret = await getReplicateWebhookSecret();
  const secretBytes = decodeBase64(secret.slice("whsec_".length));
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    secretBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signedContent = `${input.webhookId}.${input.webhookTimestamp}.${input.rawBody}`;
  const expected = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      cryptoKey,
      new TextEncoder().encode(signedContent),
    ),
  );

  return input.webhookSignature.split(/\s+/).some((candidate) => {
    const [version, signature] = candidate.split(",", 2);
    if (version !== "v1" || !signature) return false;
    try {
      return constantTimeEqual(expected, decodeBase64(signature));
    } catch {
      return false;
    }
  });
}
