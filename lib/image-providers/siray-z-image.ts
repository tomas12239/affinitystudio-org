import type {
  ProviderCreateResult,
  ProviderTaskStatus,
} from "@/lib/image-provider-adapters";
import type { ImageGenerationRequestParams } from "@/types/image-generation";

export const SIRAY_Z_IMAGE_T2I_MODEL = "alibaba/z-image-turbo-t2i";

const API_BASE = (process.env.SIRAY_BASE_URL || "https://api.siray.ai")
  .trim()
  .replace(/\/$/, "");
const GENERATION_PATH = "/v1/images/generations/async";

export type SirayGenerationResponse = {
  code?: unknown;
  message?: unknown;
  task_id?: unknown;
  taskId?: unknown;
  id?: unknown;
  data?: string | {
    task_id?: unknown;
    taskId?: unknown;
    id?: unknown;
    action?: unknown;
    status?: unknown;
    progress?: unknown;
    outputs?: unknown;
    fail_reason?: unknown;
  };
};

function apiKey() {
  return process.env.SIRAY_API_KEY?.trim() || "";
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
  if (!raw) return {} as SirayGenerationResponse;
  try {
    return JSON.parse(raw) as SirayGenerationResponse;
  } catch {
    return { code: "invalid_json", message: raw } as SirayGenerationResponse;
  }
}

function size(aspectRatio: string) {
  if (aspectRatio === "4:3" || aspectRatio === "16:9" || aspectRatio === "3:2") {
    return "1024x768";
  }
  if (aspectRatio === "3:4" || aspectRatio === "9:16" || aspectRatio === "2:3") {
    return "768x1024";
  }
  return "1024x1024";
}

function outputUrl(outputs: unknown) {
  if (!Array.isArray(outputs)) return undefined;
  return outputs.find(
    (value): value is string =>
      typeof value === "string" && value.startsWith("https://"),
  );
}

function progressPercent(value: unknown) {
  if (typeof value === "string") {
    const parsed = Number.parseFloat(value.replace("%", ""));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function nonEmptyString(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/**
 * Siray has returned both the documented snake_case task id and normalized
 * gateway variants in production. Treat the presence of an id on a successful
 * HTTP response as authoritative; the provider's `code` field is not stable
 * across gateway versions (for example, `success`, `0`, and `200`).
 */
export function sirayTaskId(payload: SirayGenerationResponse) {
  const data = payload.data;
  if (typeof data === "string") return nonEmptyString(data);
  return (
    nonEmptyString(data?.task_id) ||
    nonEmptyString(data?.taskId) ||
    nonEmptyString(data?.id) ||
    nonEmptyString(payload.task_id) ||
    nonEmptyString(payload.taskId) ||
    nonEmptyString(payload.id)
  );
}

export async function createSirayZImageTask(input: {
  params: ImageGenerationRequestParams;
}): Promise<ProviderCreateResult> {
  if (!apiKey()) {
    return {
      outcome: "rejected",
      retryable: false,
      code: "siray_api_key_missing",
      message: "Siray API key is not configured",
    };
  }
  if (input.params.mode !== "t2i") {
    return {
      outcome: "rejected",
      retryable: false,
      code: "siray_z_image_t2i_only",
      message: "Siray Z-Image Turbo does not support image editing",
    };
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${GENERATION_PATH}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: SIRAY_Z_IMAGE_T2I_MODEL,
        prompt: input.params.prompt,
        size: size(input.params.aspectRatio),
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    return {
      outcome: "unknown",
      code: "siray_create_outcome_unknown",
      message: truncate(error),
    };
  }

  const payload = await readJson(response);
  if (!response.ok) {
    return {
      outcome: "rejected",
      retryable: retryableStatus(response.status),
      code: `siray_http_${response.status}`,
      message: truncate(payload.message || "Siray rejected the request"),
    };
  }
  const taskId = sirayTaskId(payload);
  if (!taskId) {
    return {
      outcome: "unknown",
      code: "siray_create_missing_task_id",
      message: truncate(payload.message || "Siray accepted the request without a task id"),
    };
  }
  return { outcome: "accepted", externalTaskId: taskId };
}

export function parseSirayTaskStatus(
  payload: SirayGenerationResponse,
): ProviderTaskStatus {
  const data = typeof payload.data === "object" ? payload.data : undefined;
  const state = String(data?.status || "NOT_START").toUpperCase();
  if (state === "SUCCESS") {
    const resultUrl = outputUrl(data?.outputs);
    if (resultUrl) {
      return { status: "succeeded", rawState: state, resultUrl };
    }
    return {
      status: "failed",
      rawState: "success_without_result",
      code: "missing_result_url",
      message: "Siray completed without an image URL",
    };
  }
  if (state === "FAILURE" || state === "FAILED" || payload.code === "error") {
    return {
      status: "failed",
      rawState: state,
      code: "siray_generation_failed",
      message: truncate(data?.fail_reason || payload.message || "Siray image generation failed"),
    };
  }
  return {
    status: "processing",
    rawState: state,
    progress: progressPercent(data?.progress),
  };
}

export async function querySirayZImageTask(
  taskId: string,
): Promise<ProviderTaskStatus> {
  if (!apiKey()) throw new Error("siray_api_key_missing");
  const response = await fetch(
    `${API_BASE}${GENERATION_PATH}/${encodeURIComponent(taskId)}`,
    {
      headers: { Authorization: `Bearer ${apiKey()}` },
      signal: AbortSignal.timeout(20_000),
    },
  );
  const payload = await readJson(response);
  if (!response.ok) throw new Error(`siray_query_http_${response.status}`);
  return parseSirayTaskStatus(payload);
}
