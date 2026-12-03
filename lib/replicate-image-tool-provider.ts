import {
  assertPublicHttpsWebhookBaseUrl,
  postReplicateCreate,
  readReplicateResponse,
} from "@/lib/replicate-create-safety";
import { getUuid } from "@/lib/hash";
import { newStorage } from "@/lib/storage";
import { failImageGenerationAndRefundOnce } from "@/lib/image-generation-finalizer";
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
import type { ImageGeneration } from "@/types/image-generation";

export type ReplicateImageToolSlug =
  | "background-remover"
  | "watermark-remover";

export type ReplicateImageToolConfig = {
  slug: ReplicateImageToolSlug;
  toolType: "background_remover" | "watermark_remover";
  batchMode: "background_remove" | "watermark_remove";
  theme: string;
  prompt: string;
  model: string;
  version: string;
  buildInput: (imageUrl: string) => Record<string, unknown>;
};

export const BACKGROUND_REMOVER_CONFIG: ReplicateImageToolConfig = {
  slug: "background-remover",
  toolType: "background_remover",
  batchMode: "background_remove",
  theme: "Background Remover",
  prompt: "Remove image background",
  model: "lucataco/remove-bg",
  version:
    process.env.REPLICATE_BACKGROUND_REMOVER_VERSION ||
    "95fcc2a26d3899cd6c2691c900465aaeff466285a65c14638cc5f36f34befaf1",
  buildInput: (imageUrl) => ({ image: imageUrl }),
};

export const WATERMARK_REMOVER_CONFIG: ReplicateImageToolConfig = {
  slug: "watermark-remover",
  toolType: "watermark_remover",
  batchMode: "watermark_remove",
  theme: "Watermark Remover",
  prompt: "Remove all watermarks and reconstruct the original background",
  model: "prunaai/p-image-edit",
  version:
    process.env.REPLICATE_WATERMARK_REMOVER_VERSION ||
    "3239a09914920a6bf519253ab0308a1fb6c363f8ec57e7a4163c8cc16b17f967",
  buildInput: (imageUrl) => ({
    images: [imageUrl],
    prompt:
      "Identify and remove only clearly superimposed watermark overlays, such as repeated watermark patterns, translucent ownership marks, sample stamps, signatures, or date stamps, from image 1. Reconstruct only the pixels covered by those overlays. Preserve all legitimate content that belongs to the original image, including product branding, labels, logos, signs, captions, native printed text, faces, objects, composition, colors, lighting, aspect ratio, and every unmarked detail. Do not redesign, simplify, crop, or otherwise edit the image.",
    turbo: true,
    aspect_ratio: "match_input_image",
    replicate_weights: "default",
    disable_safety_checker: false,
  }),
};

export const REPLICATE_IMAGE_TOOL_PROVIDER = "replicate";

const PROVIDER_TIMEOUT_MS = 15_000;
const SOURCE_TIMEOUT_MS = 15_000;
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 100 * 1024 * 1024;
const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;
const WEBHOOK_SECRET_CACHE_MS = 6 * 60 * 60 * 1000;

type ReplicateStatus =
  | "starting"
  | "processing"
  | "succeeded"
  | "failed"
  | "canceled";

export type ReplicateImageToolPrediction = {
  id: string;
  status: ReplicateStatus;
  output?: unknown;
  error?: unknown;
  model?: string;
  metrics?: {
    predict_time?: number;
    total_time?: number;
  };
};

export class ReplicateImageToolError extends Error {
  outcomeUnknown: boolean;
  status?: number;
  attempts?: number;

  constructor(
    message: string,
    options?: { outcomeUnknown?: boolean; status?: number; attempts?: number },
  ) {
    super(message);
    this.name = "ReplicateImageToolError";
    this.outcomeUnknown = options?.outcomeUnknown === true;
    this.status = options?.status;
    this.attempts = options?.attempts;
  }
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
        // Invalid storage settings are reported by the storage layer.
      }
    }
  }
  return hosts;
}

export function assertAllowedReplicateImageToolSourceUrl(value: string) {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("image_source_url_invalid");
  }

  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    !configuredStorageHosts().has(parsed.hostname.toLowerCase())
  ) {
    throw new Error("image_source_url_not_allowed");
  }
}

export async function inspectReplicateImageToolSource(imageUrl: string) {
  const response = await fetch(imageUrl, {
    signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`image_source_unavailable:${response.status}`);
  }

  const contentType = (response.headers.get("content-type") || "")
    .split(";")[0]
    .toLowerCase();
  if (!contentType.startsWith("image/")) {
    throw new Error("image_source_not_image");
  }

  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_SOURCE_BYTES) {
    throw new Error("image_source_too_large");
  }

  const buffer = await response.arrayBuffer();
  if (!buffer.byteLength || buffer.byteLength > MAX_SOURCE_BYTES) {
    throw new Error("image_source_too_large");
  }

  return { bytes: buffer.byteLength, contentType };
}

async function readProviderJson(response: Response) {
  const result = await readReplicateResponse(response, "replicate_query");
  if (result.nonJsonMessage) {
    throw new ReplicateImageToolError(result.nonJsonMessage, {
      status: response.status,
    });
  }
  return result.payload;
}

export function isRetryableReplicateImageToolCreateError(
  error: unknown,
): error is ReplicateImageToolError & { status: number } {
  return (
    error instanceof ReplicateImageToolError &&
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

function isRetryablePredictionFailure(
  prediction: ReplicateImageToolPrediction,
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

export async function createReplicateImageToolPrediction(input: {
  config: ReplicateImageToolConfig;
  imageUrl: string;
  generationId: string;
  webhookBaseUrl: string;
  maxAttempts?: number;
}) {
  const validWebhookBaseUrl = assertPublicHttpsWebhookBaseUrl(
    input.webhookBaseUrl,
  );
  const webhookUrl = new URL(
    `/api/${input.config.slug}/webhook/`,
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
        version: input.config.version,
        input: input.config.buildInput(input.imageUrl),
        webhook: webhookUrl.toString(),
        webhook_events_filter: ["completed"],
      }),
      timeoutMs: PROVIDER_TIMEOUT_MS,
      operation: "image_tool_create",
      generationId: input.generationId,
      existingPredictionId: async () =>
        (await findImageGenerationByUuid(input.generationId))
          ?.replicate_prediction_id || undefined,
      maxAttempts: input.maxAttempts,
    });
  } catch (error) {
    throw new ReplicateImageToolError(
      error instanceof Error ? error.message : "replicate_create_unavailable",
      { outcomeUnknown: true },
    );
  }

  const payload = result.payload;
  // A prediction ID in an error response still identifies an accepted task.
  if (typeof payload.id === "string" && payload.id) {
    return payload as unknown as ReplicateImageToolPrediction;
  }
  if (
    result.status < 200 ||
    result.status >= 300 ||
    typeof payload.id !== "string"
  ) {
    throw new ReplicateImageToolError(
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

  return payload as unknown as ReplicateImageToolPrediction;
}

export async function getReplicateImageToolPrediction(predictionId: string) {
  let response: Response;
  try {
    response = await fetch(
      `https://api.replicate.com/v1/predictions/${encodeURIComponent(
        predictionId,
      )}`,
      {
        headers: { Authorization: `Bearer ${getReplicateToken()}` },
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      },
    );
  } catch (error) {
    throw new ReplicateImageToolError(
      error instanceof Error ? error.message : "replicate_status_unavailable",
      { outcomeUnknown: true },
    );
  }

  const payload = await readProviderJson(response);
  if (!response.ok) {
    throw new ReplicateImageToolError(
      typeof payload.detail === "string"
        ? payload.detail
        : `replicate_status_failed:${response.status}`,
      { outcomeUnknown: response.status >= 500, status: response.status },
    );
  }
  return payload as unknown as ReplicateImageToolPrediction;
}

export async function retryReplicateImageToolPrediction(input: {
  config: ReplicateImageToolConfig;
  generation: ImageGeneration;
  prediction: ReplicateImageToolPrediction;
  webhookBaseUrl: string;
  source: "polling" | "webhook";
}) {
  const currentAttemptNo = input.generation.active_attempt_no || 1;
  if (
    currentAttemptNo >= 2 ||
    !isRetryablePredictionFailure(input.prediction)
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

  const imageUrl = claimed.request_params?.publicImageUrls?.[0];
  if (!imageUrl) {
    await failImageGenerationAndRefundOnce({
      record: claimed,
      errorCode: `${input.config.slug}_retry_params_missing`,
      providerCode: "retry_params_missing",
      providerMessage: "Stored retry parameters are incomplete",
      stage: "replicate_retry_rebuild",
      provider: "replicate",
      attemptNo: currentAttemptNo + 1,
    });
    return {
      handled: true as const,
      record: (await findImageGenerationByUuid(claimed.uuid)) || claimed,
    };
  }

  await appendImageProviderAttemptEvent(claimed.uuid, {
    attemptNo: currentAttemptNo + 1,
    role: "retry",
    provider: "replicate",
    model: claimed.actual_model || input.config.model,
    failedExternalTaskId: input.prediction.id,
    event: `${input.config.toolType}_retry_starting`,
    status: "starting",
    trigger: "provider_transient_failure",
    source: input.source,
    occurredAt: new Date().toISOString(),
  }).catch(() => undefined);

  try {
    const retriedPrediction = await createReplicateImageToolPrediction({
      config: input.config,
      imageUrl,
      generationId: claimed.uuid,
      webhookBaseUrl: input.webhookBaseUrl,
    });
    const attached = await attachReplicatePredictionIfActive(
      claimed.uuid,
      retriedPrediction.id,
    );
    if (!attached) throw new Error("replicate_retry_prediction_conflict");
    return { handled: true as const, record: attached };
  } catch (error) {
    if (error instanceof ReplicateImageToolError && error.outcomeUnknown) {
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
      errorCode: `${input.config.slug}_retry_create_failed`,
      providerCode:
        error instanceof ReplicateImageToolError
          ? error.status
          : "retry_create_failed",
      providerMessage: error instanceof Error ? error.message : String(error),
      stage: "replicate_retry_create",
      provider: "replicate",
      attemptNo: currentAttemptNo + 1,
    });
    return {
      handled: true as const,
      record: (await findImageGenerationByUuid(claimed.uuid)) || claimed,
    };
  }
}

function extractOutputUrl(output: unknown) {
  if (typeof output === "string" && output.startsWith("https://")) {
    return output;
  }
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

export async function finalizeReplicateImageToolGeneration(input: {
  config: ReplicateImageToolConfig;
  generation: ImageGeneration;
  prediction: ReplicateImageToolPrediction;
  source: "polling" | "webhook";
}) {
  if (
    input.generation.status === "completed" &&
    input.generation.generated_image_url
  ) {
    return {
      status: "completed" as const,
      image: input.generation.generated_image_url,
    };
  }

  const outputUrl = extractOutputUrl(input.prediction.output);
  const claimed = await claimReplicateImageFinalization({
    generationUuid: input.generation.uuid,
    predictionId: input.prediction.id,
    temporaryOutputUrl: outputUrl,
  });
  if (!claimed) {
    const latest = await findImageGenerationByUuid(input.generation.uuid);
    if (latest?.status === "completed" && latest.generated_image_url) {
      return { status: "completed" as const, image: latest.generated_image_url };
    }
    return { status: "processing" as const };
  }

  try {
    const outputResponse = await fetch(outputUrl, {
      headers: { Authorization: `Bearer ${getReplicateToken()}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (!outputResponse.ok) {
      throw new Error(
        `replicate_output_download_failed:${outputResponse.status}`,
      );
    }

    const contentType = (
      outputResponse.headers.get("content-type") || "image/png"
    )
      .split(";")[0]
      .toLowerCase();
    if (!contentType.startsWith("image/")) {
      throw new Error("replicate_output_not_image");
    }

    const buffer = new Uint8Array(await outputResponse.arrayBuffer());
    if (!buffer.byteLength || buffer.byteLength > MAX_OUTPUT_BYTES) {
      throw new Error("replicate_output_size_invalid");
    }

    const stored = await newStorage().uploadFile({
      body: buffer,
      key: `generated-images/${claimed.user_uuid}/${input.config.slug}-${
        claimed.uuid
      }-${getUuid()}.${outputExtension(contentType)}`,
      contentType,
    });
    if (!stored?.url) throw new Error(`${input.config.slug}_result_upload_failed`);

    const completed = await completeReplicateImageFinalization({
      generationUuid: claimed.uuid,
      predictionId: input.prediction.id,
      storedImageUrl: stored.url,
      costTime: input.prediction.metrics?.total_time
        ? Math.round(input.prediction.metrics.total_time * 1000)
        : undefined,
    });
    if (!completed) throw new Error(`${input.config.slug}_result_persist_failed`);

    await updateImageGeneration(completed.uuid, {
      provider_error_details: {
        provider: REPLICATE_IMAGE_TOOL_PROVIDER,
        predictionId: input.prediction.id,
        providerOutputUrl: outputUrl,
        resultStoredInR2: true,
        completionSource: input.source,
        toolType: input.config.toolType,
      },
    }).catch(() => undefined);
    await appendImageProviderAttemptEvent(completed.uuid, {
      attemptNo: completed.active_attempt_no || 1,
      role: (completed.active_attempt_no || 1) > 1 ? "retry" : "primary",
      provider: "replicate",
      model: completed.actual_model || input.config.model,
      externalTaskId: input.prediction.id,
      event: `${input.config.toolType}_completed`,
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
    }).catch(() => undefined);
    throw error;
  }
}

let cachedWebhookSecret:
  | { value: string; expiresAt: number }
  | undefined;

async function getReplicateWebhookSecret() {
  if (cachedWebhookSecret && cachedWebhookSecret.expiresAt > Date.now()) {
    return cachedWebhookSecret.value;
  }
  const response = await fetch(
    "https://api.replicate.com/v1/webhooks/default/secret",
    {
      headers: { Authorization: `Bearer ${getReplicateToken()}` },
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

export async function verifyReplicateImageToolWebhook(input: {
  rawBody: string;
  webhookId: string | null;
  webhookTimestamp: string | null;
  webhookSignature: string | null;
}) {
  if (!input.webhookId || !input.webhookTimestamp || !input.webhookSignature) {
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
