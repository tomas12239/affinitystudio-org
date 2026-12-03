import type {
  ProviderCreateResult,
  ProviderTaskStatus,
} from "@/lib/image-provider-adapters";
import type { ImageGenerationRequestParams } from "@/types/image-generation";

export const RUNWARE_Z_IMAGE_MODEL = "runware:z-image@turbo";

const API_BASE = (process.env.RUNWARE_BASE_URL || "https://api.runware.ai/v1")
  .trim()
  .replace(/\/$/, "");
const REQUEST_TIMEOUT_MS = 30_000;

export type RunwareImageResponseItem = {
  taskType?: unknown;
  taskUUID?: unknown;
  status?: unknown;
  progress?: unknown;
  imageURL?: unknown;
  imageDataURI?: unknown;
  cost?: unknown;
  code?: unknown;
  message?: unknown;
  error?: { code?: unknown; message?: unknown } | unknown;
};

export type RunwareImageResponse = {
  data?: RunwareImageResponseItem[] | RunwareImageResponseItem;
  errors?: RunwareImageResponseItem[] | RunwareImageResponseItem;
};

function apiKey() {
  return process.env.RUNWARE_API_KEY?.trim() || "";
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
  if (!raw) return {} as RunwareImageResponse;
  try {
    return JSON.parse(raw) as RunwareImageResponse;
  } catch {
    return { errors: [{ message: raw }] } as RunwareImageResponse;
  }
}

function list(value: RunwareImageResponse["data"] | RunwareImageResponse["errors"]) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function dimensions(aspectRatio: string) {
  const values: Record<string, { width: number; height: number }> = {
    "1:1": { width: 1024, height: 1024 },
    "16:9": { width: 1344, height: 768 },
    "9:16": { width: 768, height: 1344 },
    "3:2": { width: 1216, height: 832 },
    "2:3": { width: 832, height: 1216 },
    "4:3": { width: 1152, height: 896 },
    "3:4": { width: 896, height: 1152 },
    "5:4": { width: 1120, height: 896 },
    "4:5": { width: 896, height: 1120 },
    "21:9": { width: 1536, height: 640 },
  };
  return values[aspectRatio] || values["1:1"];
}

function errorDetails(item: RunwareImageResponseItem | undefined) {
  const nested = item?.error;
  const code =
    nested && typeof nested === "object" && "code" in nested
      ? text(nested.code)
      : text(item?.code || item?.status || "runware_error");
  const message =
    nested && typeof nested === "object" && "message" in nested
      ? text(nested.message)
      : text(item?.message || nested || "Runware image generation failed");
  return { code, message: truncate(message) };
}

export function runwareTaskId(payload: RunwareImageResponse | RunwareImageResponseItem) {
  if ("taskUUID" in payload && typeof payload.taskUUID === "string") {
    return payload.taskUUID;
  }
  return [...list((payload as RunwareImageResponse).data), ...list((payload as RunwareImageResponse).errors)]
    .map((item) => item.taskUUID)
    .find((value): value is string => typeof value === "string" && value.length > 0);
}

export async function createRunwareZImageTask(input: {
  params: ImageGenerationRequestParams;
  callbackUrl?: string;
}): Promise<ProviderCreateResult> {
  if (!apiKey()) {
    return {
      outcome: "rejected",
      retryable: false,
      code: "runware_api_key_missing",
      message: "Runware API key is not configured",
    };
  }

  const taskUUID = crypto.randomUUID();
  const size = dimensions(input.params.aspectRatio);
  const body: Record<string, unknown> = {
    taskType: "imageInference",
    taskUUID,
    model: RUNWARE_Z_IMAGE_MODEL,
    positivePrompt: input.params.prompt,
    width: size.width,
    height: size.height,
    steps: 8,
    numberResults: 1,
    outputType: "URL",
    outputFormat: "PNG",
    deliveryMethod: "async",
    includeCost: true,
    ...(input.callbackUrl ? { webhookURL: input.callbackUrl } : {}),
  };
  if (input.params.mode === "edit" && input.params.publicImageUrls[0]) {
    body.inputs = { seedImage: input.params.publicImageUrls[0] };
    body.strength = 0.8;
  }

  let response: Response;
  try {
    response = await fetch(API_BASE, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([body]),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    return {
      outcome: "unknown",
      code: "runware_create_outcome_unknown",
      message: truncate(error),
    };
  }

  const payload = await readJson(response);
  if (!response.ok) {
    const details = errorDetails(list(payload.errors)[0]);
    return {
      outcome: "rejected",
      retryable: retryableStatus(response.status),
      code: `runware_http_${response.status}`,
      message: details.message,
    };
  }
  const rejected = list(payload.errors).find(
    (item) => !item.taskUUID || item.taskUUID === taskUUID,
  );
  if (rejected) {
    const details = errorDetails(rejected);
    return {
      outcome: "rejected",
      retryable: /timeout|rate|capacity|queue|temporar/i.test(
        `${details.code} ${details.message}`,
      ),
      code: `runware_${details.code || "rejected"}`,
      message: details.message,
    };
  }
  const acceptedTaskId = runwareTaskId(payload);
  if (acceptedTaskId && acceptedTaskId !== taskUUID) {
    return {
      outcome: "unknown",
      code: "runware_create_task_id_mismatch",
      message: "Runware returned a different task UUID",
    };
  }
  return { outcome: "accepted", externalTaskId: taskUUID };
}

export function parseRunwareImageResponse(
  payload: RunwareImageResponse | RunwareImageResponseItem,
): ProviderTaskStatus {
  const isItem =
    "taskUUID" in payload ||
    "status" in payload ||
    "imageURL" in payload ||
    "imageDataURI" in payload;
  const container: RunwareImageResponse | undefined = isItem
    ? undefined
    : (payload as RunwareImageResponse);
  const errorItem = container ? list(container.errors)[0] : undefined;
  if (errorItem) {
    const details = errorDetails(errorItem);
    return {
      status: "failed",
      rawState: text(errorItem.status || "error"),
      code: details.code,
      message: details.message,
    };
  }
  const item: RunwareImageResponseItem | undefined = container
    ? list(container.data)[0]
    : (payload as RunwareImageResponseItem);
  if (!item) {
    return { status: "processing", rawState: "processing" };
  }
  const state = text(item.status || (item.imageURL || item.imageDataURI ? "success" : "processing"));
  if (state === "error" || state === "failed" || item.error) {
    const details = errorDetails(item);
    return {
      status: "failed",
      rawState: state || "error",
      code: details.code,
      message: details.message,
    };
  }
  if (state === "success" || item.imageURL || item.imageDataURI) {
    if (typeof item.imageURL === "string" && item.imageURL.startsWith("https://")) {
      return { status: "succeeded", rawState: "success", resultUrl: item.imageURL };
    }
    return {
      status: "failed",
      rawState: "success_without_result",
      code: "missing_result_url",
      message: "Runware completed without an image URL",
    };
  }
  return {
    status: "processing",
    rawState: state || "processing",
    progress: Number.isFinite(Number(item.progress)) ? Number(item.progress) : undefined,
  };
}

export async function queryRunwareZImageTask(
  taskUUID: string,
): Promise<ProviderTaskStatus> {
  if (!apiKey()) throw new Error("runware_api_key_missing");
  const response = await fetch(API_BASE, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([{ taskType: "getResponse", taskUUID }]),
    signal: AbortSignal.timeout(20_000),
  });
  const payload = await readJson(response);
  if (!response.ok) throw new Error(`runware_query_http_${response.status}`);
  return parseRunwareImageResponse(payload);
}

export function isExpectedRunwareImageModel(model: unknown) {
  return model === undefined || model === RUNWARE_Z_IMAGE_MODEL;
}
