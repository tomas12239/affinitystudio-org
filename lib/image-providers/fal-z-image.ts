import type {
  ProviderCreateResult,
  ProviderTaskStatus,
} from "@/lib/image-provider-adapters";
import type { ImageGenerationRequestParams } from "@/types/image-generation";

export const FAL_Z_IMAGE_T2I_MODEL = "fal-ai/z-image/turbo";
export const FAL_Z_IMAGE_EDIT_MODEL = "fal-ai/z-image/turbo/image-to-image";

const QUEUE_BASE = (process.env.FAL_QUEUE_BASE_URL || "https://queue.fal.run")
  .trim()
  .replace(/\/$/, "");

export type FalQueueStatus = {
  request_id?: unknown;
  status?: unknown;
  response_url?: unknown;
  error?: unknown;
  detail?: unknown;
};

export type FalImageResult = {
  images?: Array<{ url?: unknown }>;
  error?: unknown;
  detail?: unknown;
};

export type FalImageWebhookPayload = {
  request_id?: unknown;
  gateway_request_id?: unknown;
  status?: unknown;
  payload?: FalImageResult;
  error?: unknown;
};

function apiKey() {
  return process.env.FAL_KEY?.trim() || "";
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
  const raw = await response.text();
  if (!raw) return {} as Record<string, unknown>;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return { detail: raw };
  }
}

function endpointForMode(mode: ImageGenerationRequestParams["mode"]) {
  return mode === "edit" ? FAL_Z_IMAGE_EDIT_MODEL : FAL_Z_IMAGE_T2I_MODEL;
}

function falImageSize(aspectRatio: string) {
  const values: Record<string, string> = {
    "1:1": "square_hd",
    "4:3": "landscape_4_3",
    "3:4": "portrait_4_3",
    "16:9": "landscape_16_9",
    "9:16": "portrait_16_9",
  };
  return values[aspectRatio] || "square_hd";
}

function resultUrl(payload: FalImageResult) {
  return payload.images
    ?.map((image) => image?.url)
    .find((value): value is string => typeof value === "string" && value.startsWith("https://"));
}

export async function createFalZImageTask(input: {
  params: ImageGenerationRequestParams;
  callbackUrl?: string;
}): Promise<ProviderCreateResult> {
  if (!apiKey()) {
    return {
      outcome: "rejected",
      retryable: false,
      code: "fal_api_key_missing",
      message: "fal API key is not configured",
    };
  }
  const endpoint = endpointForMode(input.params.mode);
  const url = new URL(`${QUEUE_BASE}/${endpoint}`);
  if (input.callbackUrl) url.searchParams.set("fal_webhook", input.callbackUrl);
  const body: Record<string, unknown> = {
    prompt: input.params.prompt,
    image_size: falImageSize(input.params.aspectRatio),
    num_inference_steps: 8,
    num_images: 1,
    output_format: "png",
    acceleration: "regular",
    enable_safety_checker: true,
  };
  if (input.params.mode === "edit") {
    body.image_url = input.params.publicImageUrls[0];
    body.strength = 0.6;
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Key ${apiKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    return {
      outcome: "unknown",
      code: "fal_create_outcome_unknown",
      message: truncate(error),
    };
  }
  const payload = await readJson(response);
  if (!response.ok) {
    return {
      outcome: "rejected",
      retryable: retryableStatus(response.status),
      code: `fal_http_${response.status}`,
      message: truncate(payload.detail || payload.error || "fal rejected the request"),
    };
  }
  if (typeof payload.request_id !== "string" || !payload.request_id) {
    return {
      outcome: "unknown",
      code: "fal_create_missing_request_id",
      message: "fal accepted the request without a request id",
    };
  }
  return { outcome: "accepted", externalTaskId: payload.request_id };
}

export function parseFalImageResult(payload: FalImageResult): ProviderTaskStatus {
  const url = resultUrl(payload);
  if (url) return { status: "succeeded", rawState: "COMPLETED", resultUrl: url };
  if (payload.error || payload.detail) {
    return {
      status: "failed",
      rawState: "ERROR",
      code: "fal_generation_failed",
      message: truncate(payload.error || payload.detail),
    };
  }
  return {
    status: "failed",
    rawState: "completed_without_result",
    code: "missing_result_url",
    message: "fal completed without an image URL",
  };
}

export function parseFalImageWebhook(
  payload: FalImageWebhookPayload,
): ProviderTaskStatus {
  if (String(payload.status || "").toUpperCase() === "ERROR" || payload.error) {
    return {
      status: "failed",
      rawState: "ERROR",
      code: "fal_generation_failed",
      message: truncate(payload.error || "fal image generation failed"),
    };
  }
  return parseFalImageResult(payload.payload || {});
}

export async function queryFalZImageTask(input: {
  requestId: string;
  model: string;
}): Promise<ProviderTaskStatus> {
  if (!apiKey()) throw new Error("fal_api_key_missing");
  const endpoint = isExpectedFalImageModel(input.model)
    ? input.model
    : FAL_Z_IMAGE_T2I_MODEL;
  const base = `${QUEUE_BASE}/${endpoint}/requests/${encodeURIComponent(input.requestId)}`;
  const statusResponse = await fetch(`${base}/status`, {
    headers: { Authorization: `Key ${apiKey()}` },
    signal: AbortSignal.timeout(20_000),
  });
  const statusPayload = (await readJson(statusResponse)) as FalQueueStatus;
  if (!statusResponse.ok) throw new Error(`fal_query_http_${statusResponse.status}`);
  const state = String(statusPayload.status || "IN_QUEUE").toUpperCase();
  if (state === "ERROR" || state === "FAILED") {
    return {
      status: "failed",
      rawState: state,
      code: "fal_generation_failed",
      message: truncate(statusPayload.error || statusPayload.detail || "fal image generation failed"),
    };
  }
  if (state !== "COMPLETED") return { status: "processing", rawState: state };

  const resultResponse = await fetch(base, {
    headers: { Authorization: `Key ${apiKey()}` },
    signal: AbortSignal.timeout(20_000),
  });
  const resultPayload = (await readJson(resultResponse)) as FalImageResult;
  if (!resultResponse.ok) throw new Error(`fal_result_http_${resultResponse.status}`);
  return parseFalImageResult(resultPayload);
}

export function isExpectedFalImageModel(model: unknown): model is string {
  return model === FAL_Z_IMAGE_T2I_MODEL || model === FAL_Z_IMAGE_EDIT_MODEL;
}
