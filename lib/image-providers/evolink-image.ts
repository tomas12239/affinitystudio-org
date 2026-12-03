import type {
  ProviderCreateResult,
  ProviderTaskStatus,
} from "@/lib/image-provider-adapters";
import type { ImageGenerationRequestParams } from "@/types/image-generation";
import { EVOLINK_Z_IMAGE_MODEL } from "@/lib/image-generation-routing";

const API_BASE = (process.env.EVOLINK_BASE_URL || "https://api.evolink.ai")
  .trim()
  .replace(/\/$/, "");

export type EvolinkImageTask = {
  id?: unknown;
  model?: unknown;
  status?: unknown;
  progress?: unknown;
  results?: unknown;
  error?: { code?: unknown; message?: unknown; type?: unknown } | unknown;
};

function apiKey() {
  return process.env.EVOLINK_API_KEY?.trim() || "";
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

function evolinkSize(aspectRatio: string) {
  const supported = new Set([
    "1:1",
    "2:3",
    "3:2",
    "3:4",
    "4:3",
    "9:16",
    "16:9",
    "1:2",
    "2:1",
  ]);
  if (supported.has(aspectRatio)) return aspectRatio;
  if (aspectRatio === "4:5") return "3:4";
  if (aspectRatio === "5:4") return "4:3";
  if (aspectRatio === "21:9") return "2:1";
  return "1:1";
}

async function readJson(response: Response) {
  const raw = await response.text();
  if (!raw) return {} as Record<string, unknown>;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return { message: raw } as Record<string, unknown>;
  }
}

export async function createEvolinkZImageTask(input: {
  params: ImageGenerationRequestParams;
  callbackUrl?: string;
}): Promise<ProviderCreateResult> {
  if (!apiKey()) {
    return {
      outcome: "rejected",
      retryable: false,
      code: "evolink_api_key_missing",
      message: "EvoLink API key is not configured",
    };
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/v1/images/generations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: EVOLINK_Z_IMAGE_MODEL,
        prompt: input.params.prompt.slice(0, 2000),
        size: evolinkSize(input.params.aspectRatio),
        nsfw_check: true,
        ...(input.callbackUrl ? { callback_url: input.callbackUrl } : {}),
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    return {
      outcome: "unknown",
      code: "evolink_create_outcome_unknown",
      message: truncate(error),
    };
  }

  const payload = await readJson(response);
  if (!response.ok) {
    return {
      outcome: "rejected",
      retryable: retryableStatus(response.status),
      code: `evolink_http_${response.status}`,
      message: truncate(payload.message || payload.error || "EvoLink rejected the request"),
    };
  }
  if (typeof payload.id !== "string" || !payload.id) {
    return {
      outcome: "unknown",
      code: "evolink_create_missing_task_id",
      message: "EvoLink accepted the request without a task id",
    };
  }
  return { outcome: "accepted", externalTaskId: payload.id };
}

export function parseEvolinkImageTask(payload: EvolinkImageTask): ProviderTaskStatus {
  const state = typeof payload.status === "string" ? payload.status : "processing";
  if (state === "completed") {
    const url = Array.isArray(payload.results)
      ? payload.results.find(
          (value): value is string =>
            typeof value === "string" && value.startsWith("https://"),
        )
      : undefined;
    return url
      ? { status: "succeeded", rawState: state, resultUrl: url }
      : {
          status: "failed",
          rawState: "completed_without_result",
          code: "missing_result_url",
          message: "EvoLink completed without an image URL",
        };
  }
  if (state === "failed" || state === "canceled") {
    const error = payload.error;
    const code =
      error && typeof error === "object" && "code" in error
        ? text(error.code)
        : state;
    const message =
      error && typeof error === "object" && "message" in error
        ? text(error.message)
        : text(error || `EvoLink task ${state}`);
    return {
      status: "failed",
      rawState: state,
      code,
      message: truncate(message),
    };
  }
  return {
    status: "processing",
    rawState: state,
    progress: Number.isFinite(Number(payload.progress))
      ? Number(payload.progress)
      : undefined,
  };
}

export async function queryEvolinkImageTask(
  taskId: string,
): Promise<ProviderTaskStatus> {
  if (!apiKey()) throw new Error("evolink_api_key_missing");
  const response = await fetch(
    `${API_BASE}/v1/tasks/${encodeURIComponent(taskId)}`,
    {
      headers: { Authorization: `Bearer ${apiKey()}` },
      signal: AbortSignal.timeout(20_000),
    },
  );
  const payload = await readJson(response);
  if (!response.ok) throw new Error(`evolink_query_http_${response.status}`);
  return parseEvolinkImageTask(payload as EvolinkImageTask);
}

export function isExpectedEvolinkImageModel(model: unknown) {
  return model === undefined || model === EVOLINK_Z_IMAGE_MODEL;
}
