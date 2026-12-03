import type { ProviderCreateResult } from "@/lib/image-provider-adapters";
import type { ImageGenerationRequestParams } from "@/types/image-generation";
import { CLOUDFLARE_FLUX_SCHNELL_MODEL } from "@/lib/image-generation-routing";

const API_BASE = "https://api.cloudflare.com/client/v4/accounts";
const REQUEST_TIMEOUT_MS = 30_000;
const DEFAULT_STEPS = 4;

export type CloudflareSchnellCreateResult =
  | ProviderCreateResult
  | {
      outcome: "succeeded";
      imageDataUrl: string;
      providerRequestId?: string;
      costTime?: number;
    };

type CloudflareApiError = {
  code?: unknown;
  message?: unknown;
};

type CloudflareSchnellResponse = {
  success?: unknown;
  result?: { image?: unknown } | unknown;
  errors?: CloudflareApiError[] | unknown;
  messages?: unknown;
};

function accountId() {
  return process.env.CLOUDFLARE_WORKERS_AI_ACCOUNT_ID?.trim() || "";
}

function apiToken() {
  return process.env.CLOUDFLARE_WORKERS_AI_API_TOKEN?.trim() || "";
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

function firstApiError(payload: CloudflareSchnellResponse) {
  return Array.isArray(payload.errors) && payload.errors.length
    ? payload.errors[0]
    : undefined;
}

function errorCode(payload: CloudflareSchnellResponse, status: number) {
  const value = firstApiError(payload)?.code;
  return value === undefined || value === null || value === ""
    ? String(status)
    : String(value);
}

function errorMessage(payload: CloudflareSchnellResponse, fallback: string) {
  const error = firstApiError(payload);
  return truncate(error?.message || payload.messages || fallback);
}

function isQuotaExhausted(code: string) {
  return code === "3036";
}

function retryableStatus(status: number, code: string) {
  if (isQuotaExhausted(code)) return false;
  return status === 408 || status === 429 || status >= 500;
}

async function readPayload(response: Response) {
  const raw = await response.text();
  if (!raw) return {} as CloudflareSchnellResponse;
  try {
    return JSON.parse(raw) as CloudflareSchnellResponse;
  } catch {
    return { errors: [{ message: raw }] } as CloudflareSchnellResponse;
  }
}

function dataUrl(image: string) {
  return image.startsWith("data:image/")
    ? image
    : `data:image/jpeg;base64,${image}`;
}

export async function createCloudflareFluxSchnellImage(input: {
  params: ImageGenerationRequestParams;
}): Promise<CloudflareSchnellCreateResult> {
  if (!accountId() || !apiToken()) {
    return {
      outcome: "rejected",
      retryable: false,
      code: "cloudflare_workers_ai_credentials_missing",
      message: "Cloudflare Workers AI account ID or API token is not configured",
    };
  }

  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch(
      `${API_BASE}/${encodeURIComponent(accountId())}/ai/run/${CLOUDFLARE_FLUX_SCHNELL_MODEL}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: input.params.prompt,
          steps: DEFAULT_STEPS,
          seed: Math.floor(Math.random() * 2_147_483_647),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
  } catch (error) {
    return {
      outcome: "rejected",
      retryable: true,
      code: "cloudflare_network_error",
      message: truncate(error),
    };
  }

  const payload = await readPayload(response);
  const code = errorCode(payload, response.status);
  if (!response.ok || payload.success === false) {
    const quotaExhausted = isQuotaExhausted(code);
    return {
      outcome: "rejected",
      retryable: retryableStatus(response.status, code),
      code: quotaExhausted
        ? "cloudflare_quota_exhausted_3036"
        : `cloudflare_http_${response.status}_code_${code}`,
      message: errorMessage(
        payload,
        quotaExhausted
          ? "Cloudflare Workers AI daily neuron allocation is exhausted"
          : "Cloudflare Workers AI rejected the request",
      ),
    };
  }

  const result =
    payload.result && typeof payload.result === "object"
      ? payload.result
      : undefined;
  const image = result && "image" in result ? result.image : undefined;
  if (typeof image !== "string" || !image.trim()) {
    return {
      outcome: "rejected",
      retryable: true,
      code: "cloudflare_success_missing_image",
      message: "Cloudflare Workers AI returned success without image data",
    };
  }

  return {
    outcome: "succeeded",
    imageDataUrl: dataUrl(image.trim()),
    providerRequestId: response.headers.get("cf-ray") || undefined,
    costTime: Date.now() - startedAt,
  };
}
