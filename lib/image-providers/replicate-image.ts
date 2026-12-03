import { assertPublicHttpsWebhookBaseUrl, postReplicateCreate, readReplicateResponse } from "@/lib/replicate-create-safety";
import type {
  ProviderCreateResult,
  ProviderTaskStatus,
} from "@/lib/image-provider-adapters";
import type { ImageGenerationRequestParams } from "@/types/image-generation";
import {
  REPLICATE_FLUX_KLEIN_MODEL,
  REPLICATE_SDXL_LIGHTNING_MODEL,
} from "@/lib/image-generation-routing";

const API_BASE = "https://api.replicate.com/v1";
const REQUEST_TIMEOUT_MS = 30_000;
const SDXL_VERSION =
  process.env.REPLICATE_SDXL_LIGHTNING_VERSION?.trim() ||
  "6f7a773af6fc3e8de9d5a3c00be77c17308914bf67772726aff83496ba1e3bbe";

export type ReplicateImagePrediction = {
  id?: unknown;
  model?: unknown;
  status?: unknown;
  output?: unknown;
  error?: unknown;
  metrics?: { total_time?: unknown; predict_time?: unknown };
};

function token() {
  return process.env.REPLICATE_API_TOKEN?.trim() || "";
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value || "");
  }
}

function truncate(value: unknown, length = 800) {
  return text(value).slice(0, length);
}

function retryableStatus(status: number) {
  return status === 408 || status === 429 || status >= 500;
}

async function readJson(response: Response) {
  const result = await readReplicateResponse(response, "image_provider_response");
  return result.nonJsonMessage
    ? { detail: result.nonJsonMessage, nonJson: true }
    : result.payload;
}

const SDXL_DIMENSIONS: Record<string, { width: number; height: number }> = {
  "1:1": { width: 1024, height: 1024 },
  "16:9": { width: 1280, height: 704 },
  "9:16": { width: 704, height: 1280 },
  "3:2": { width: 1152, height: 768 },
  "2:3": { width: 768, height: 1152 },
  "4:3": { width: 1152, height: 896 },
  "3:4": { width: 896, height: 1152 },
  "5:4": { width: 1088, height: 896 },
  "4:5": { width: 896, height: 1088 },
  "21:9": { width: 1280, height: 576 },
};

function sdxlInput(params: ImageGenerationRequestParams) {
  const dimensions = SDXL_DIMENSIONS[params.aspectRatio] || SDXL_DIMENSIONS["1:1"];
  return {
    prompt: params.prompt,
    negative_prompt: "worst quality, low quality, blurry, distorted",
    width: dimensions.width,
    height: dimensions.height,
    scheduler: "K_EULER",
    num_outputs: 1,
    guidance_scale: 0,
    num_inference_steps: 4,
    disable_safety_checker: false,
  };
}

function fluxAspectRatio(params: ImageGenerationRequestParams) {
  if (params.mode === "edit" && params.aspectRatio === "auto") {
    return "match_input_image";
  }
  return params.aspectRatio === "auto" ? "1:1" : params.aspectRatio;
}

function fluxInput(params: ImageGenerationRequestParams) {
  return {
    prompt: params.prompt,
    images: params.mode === "edit" ? params.publicImageUrls : [],
    aspect_ratio: fluxAspectRatio(params),
    output_format: "webp",
    output_quality: 90,
    output_megapixels: "1",
    disable_safety_checker: false,
  };
}

async function createPrediction(input: {
  endpoint: string;
  body: Record<string, unknown>;
}): Promise<ProviderCreateResult> {
  if (!token()) {
    return {
      outcome: "rejected",
      retryable: false,
      code: "replicate_api_token_missing",
      message: "Replicate API token is not configured",
    };
  }

  if (typeof input.body.webhook === "string") {
    try {
      assertPublicHttpsWebhookBaseUrl(input.body.webhook);
    } catch {
      return {
        outcome: "rejected",
        retryable: false,
        code: "replicate_webhook_requires_public_https",
        message: "Replicate webhook requires a public HTTPS URL",
      };
    }
  }

  let result: Awaited<ReturnType<typeof postReplicateCreate>>;
  try {
    result = await postReplicateCreate({
      endpoint: input.endpoint,
      headers: {
        Authorization: `Bearer ${token()}`,
        "Content-Type": "application/json",
        Prefer: "respond-async",
        "Cancel-After": "10m",
      },
      body: JSON.stringify(input.body),
      timeoutMs: REQUEST_TIMEOUT_MS,
      operation: "routed_image_create",
      // The routing orchestrator owns the three-attempt retry budget.
      maxAttempts: 1,
    });
  } catch (error) {
    return {
      outcome: "unknown",
      code: "replicate_create_outcome_unknown",
      message: truncate(error),
    };
  }

  const payload = result.payload;
  // An error response with an ID still identifies a created task.
  if (typeof payload.id === "string" && payload.id) {
    return { outcome: "accepted", externalTaskId: payload.id };
  }
  if (result.status < 200 || result.status >= 300) {
    return {
      outcome: "rejected",
      retryable: retryableStatus(result.status),
      code: `replicate_http_${result.status}${result.nonJsonMessage ? "_non_json" : ""}`,
      message: result.nonJsonMessage || truncate(payload.detail || payload.error || "Replicate rejected the request"),
    };
  }
  if (typeof payload.id !== "string" || !payload.id) {
    return {
      outcome: "unknown",
      code: "replicate_create_missing_prediction_id",
      message: "Replicate accepted the request without a prediction id",
    };
  }
  return { outcome: "accepted", externalTaskId: payload.id };
}

export function createReplicateSdxlPrediction(input: {
  params: ImageGenerationRequestParams;
  webhookUrl?: string;
}) {
  return createPrediction({
    endpoint: `${API_BASE}/predictions`,
    body: {
      version: SDXL_VERSION,
      input: sdxlInput(input.params),
      ...(input.webhookUrl
        ? { webhook: input.webhookUrl, webhook_events_filter: ["completed"] }
        : {}),
    },
  });
}

export function createReplicateFluxKleinPrediction(input: {
  params: ImageGenerationRequestParams;
  webhookUrl?: string;
}) {
  return createPrediction({
    endpoint: `${API_BASE}/models/black-forest-labs/flux-2-klein-4b/predictions`,
    body: {
      input: fluxInput(input.params),
      ...(input.webhookUrl
        ? { webhook: input.webhookUrl, webhook_events_filter: ["completed"] }
        : {}),
    },
  });
}

export function createReplicateImageTask(input: {
  model: string;
  params: ImageGenerationRequestParams;
  webhookUrl?: string;
}) {
  return input.model === REPLICATE_SDXL_LIGHTNING_MODEL
    ? createReplicateSdxlPrediction(input)
    : createReplicateFluxKleinPrediction(input);
}

function resultUrl(output: unknown) {
  if (typeof output === "string" && output.startsWith("https://")) return output;
  if (Array.isArray(output)) {
    const first = output.find(
      (value): value is string =>
        typeof value === "string" && value.startsWith("https://"),
    );
    if (first) return first;
  }
  return undefined;
}

export function parseReplicateImagePrediction(
  payload: ReplicateImagePrediction,
): ProviderTaskStatus {
  const state = typeof payload.status === "string" ? payload.status : "processing";
  const totalTime = Number(payload.metrics?.total_time);
  const costTime = Number.isFinite(totalTime) ? Math.round(totalTime * 1000) : undefined;
  if (state === "succeeded") {
    const url = resultUrl(payload.output);
    return url
      ? { status: "succeeded", rawState: state, resultUrl: url, costTime }
      : {
          status: "failed",
          rawState: "succeeded_without_result",
          code: "missing_result_url",
          message: "Replicate succeeded without an image URL",
          costTime,
        };
  }
  if (state === "failed" || state === "canceled") {
    return {
      status: "failed",
      rawState: state,
      code: state,
      message: truncate(payload.error || `Replicate prediction ${state}`),
      costTime,
    };
  }
  return { status: "processing", rawState: state, costTime };
}

export async function queryReplicateImageTask(
  predictionId: string,
): Promise<ProviderTaskStatus> {
  if (!token()) throw new Error("replicate_api_token_missing");
  const response = await fetch(
    `${API_BASE}/predictions/${encodeURIComponent(predictionId)}`,
    {
      headers: { Authorization: `Bearer ${token()}` },
      signal: AbortSignal.timeout(20_000),
    },
  );
  const payload = await readJson(response);
  if (!response.ok) throw new Error(`replicate_query_http_${response.status}`);
  return parseReplicateImagePrediction(payload as ReplicateImagePrediction);
}

export function isExpectedReplicateImageModel(model: unknown) {
  return (
    model === undefined ||
    model === REPLICATE_SDXL_LIGHTNING_MODEL ||
    model === REPLICATE_FLUX_KLEIN_MODEL
  );
}
