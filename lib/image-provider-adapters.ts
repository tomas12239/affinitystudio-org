import type { ImageGenerationRequestParams } from "@/types/image-generation";

const GRS_CREATE_PATH = "/v1/draw/nano-banana";
const GRS_RESULT_PATH = "/v1/draw/result";
const KIE_CREATE_TASK_URL = "https://kieai.erweima.ai/api/v1/jobs/createTask";
const KIE_RECORD_INFO_URL = "https://kieai.erweima.ai/api/v1/jobs/recordInfo";

export const GRSAI_PRIMARY_IMAGE_MODEL = "gpt-image-2.5";
export const KIE_NANO_BANANA_MODEL = "google/nano-banana";
export const KIE_NANO_BANANA_EDIT_MODEL = "google/nano-banana-edit";

export type ProviderCreateResult =
  | { outcome: "accepted"; externalTaskId: string }
  | {
      outcome: "rejected";
      retryable: boolean;
      code: string;
      message: string;
    }
  | { outcome: "unknown"; code: string; message: string };

export type ProviderTaskStatus =
  | {
      status: "processing";
      rawState: string;
      progress?: number;
      costTime?: number;
    }
  | {
      status: "succeeded";
      rawState: string;
      resultUrl: string;
      costTime?: number;
    }
  | {
      status: "failed";
      rawState: string;
      code?: string;
      message: string;
      costTime?: number;
    };

function asText(value: unknown) {
  return value === undefined || value === null ? "" : String(value);
}

function truncate(value: unknown, maxLength = 600) {
  const text = asText(value);
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function isExplicitTransientStatus(status: number) {
  return [408, 429, 500, 501, 502, 503, 504].includes(status);
}

export function isGrsaiExplicitTransientStatus(status: number) {
  // GRS-AI is fronted by Cloudflare. Its 520-524 responses indicate
  // transient edge/origin failures and are safe to retry before a task ID
  // has been accepted.
  return (
    isExplicitTransientStatus(status) ||
    [520, 521, 522, 523, 524].includes(status)
  );
}

function grsaiBaseUrl() {
  return (process.env.GRSAI_BASE_URL || "https://grsaiapi.com")
    .trim()
    .replace(/\/$/, "");
}

export async function createGrsaiImageTask(
  params: ImageGenerationRequestParams
): Promise<ProviderCreateResult> {
  const apiKey = process.env.GRSAI_API_KEY?.trim();
  if (!apiKey) {
    return {
      outcome: "rejected",
      retryable: false,
      code: "grsai_api_key_missing",
      message: "GRS-AI API key is not configured",
    };
  }

  const rawModel = (params.grsaiModel || GRSAI_PRIMARY_IMAGE_MODEL).trim();
  const grsaiModel =
    !rawModel ||
    rawModel === "nano-banana-fast" ||
    rawModel === "nano-banana-2-lite" ||
    rawModel === "nano-banana-2"
      ? GRSAI_PRIMARY_IMAGE_MODEL
      : rawModel;
  const isGptImage = grsaiModel === "gpt-image-2.5";
  const body: Record<string, unknown> = {
    // Frontend model selection is presentation-only; backend routes primary GRSAI requests to gpt-image-2.5.
    model: grsaiModel,
    prompt: params.prompt,
    aspectRatio: params.aspectRatio,
    ...(isGptImage ? { quality: "auto" } : { imageSize: params.imageSize }),
    webHook: "-1",
    shutProgress: false,
  };
  if (params.publicImageUrls.length) body.urls = params.publicImageUrls;

  let response: Response;
  try {
    response = await fetch(
      `${grsaiBaseUrl()}${isGptImage ? "/v1/draw/completions" : GRS_CREATE_PATH}`,
      {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    return {
      outcome: "unknown",
      code: "grsai_create_outcome_unknown",
      message: truncate(error),
    };
  }

  if (!response.ok) {
    return {
      outcome: "rejected",
      retryable: isGrsaiExplicitTransientStatus(response.status),
      code: `grsai_http_${response.status}`,
      message: truncate(await response.text()),
    };
  }

  let payload: any;
  try {
    payload = await response.json();
  } catch (error) {
    return {
      outcome: "unknown",
      code: "grsai_create_invalid_response",
      message: truncate(error),
    };
  }

  if (payload?.code === 0 && payload?.data?.id) {
    return {
      outcome: "accepted",
      externalTaskId: String(payload.data.id),
    };
  }

  if (payload?.code === 0) {
    return {
      outcome: "unknown",
      code: "grsai_create_missing_task_id",
      message: truncate(payload?.msg || "GRS-AI accepted the request without a task id"),
    };
  }

  const numericCode = Number(payload?.code);
  return {
    outcome: "rejected",
    retryable: isGrsaiExplicitTransientStatus(numericCode),
    code: `grsai_business_${asText(payload?.code || "unknown")}`,
    message: truncate(payload?.msg || "GRS-AI rejected the request"),
  };
}

export async function queryGrsaiImageTask(
  externalTaskId: string
): Promise<ProviderTaskStatus> {
  const apiKey = process.env.GRSAI_API_KEY?.trim();
  if (!apiKey) throw new Error("grsai_api_key_missing");

  const response = await fetch(`${grsaiBaseUrl()}${GRS_RESULT_PATH}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ id: externalTaskId }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new Error(`grsai_query_http_${response.status}`);
  }

  const payload = await response.json();
  if (payload?.code === -22) {
    return {
      status: "failed",
      rawState: "task_missing",
      code: "task_missing",
      message: "Task not found",
    };
  }
  if (payload?.code !== 0 || !payload?.data) {
    throw new Error(`grsai_query_business_${asText(payload?.code || "unknown")}`);
  }

  const data = payload.data;
  if (data.status === "succeeded") {
    const resultUrl = Array.isArray(data.results) ? data.results[0]?.url : undefined;
    if (!resultUrl) {
      return {
        status: "failed",
        rawState: "succeeded_without_result",
        code: "missing_result_url",
        message: "GRS-AI succeeded without a result URL",
      };
    }
    return {
      status: "succeeded",
      rawState: "succeeded",
      resultUrl: String(resultUrl),
    };
  }
  if (data.status === "failed") {
    return {
      status: "failed",
      rawState: "failed",
      code: asText(data.code || payload.code || "provider_failed"),
      message: truncate(data.error || data.failure_reason || payload.msg || "Generation failed"),
    };
  }
  return {
    status: "processing",
    rawState: asText(data.status || "processing"),
    progress: Number.isFinite(Number(data.progress)) ? Number(data.progress) : undefined,
  };
}

export function getKieFallbackModel(params: ImageGenerationRequestParams) {
  // Stored/requested frontend model names must not influence provider
  // selection, including retries of historical records.
  return params.mode === "edit" && params.publicImageUrls.length
    ? KIE_NANO_BANANA_EDIT_MODEL
    : KIE_NANO_BANANA_MODEL;
}

export async function createKieImageTask(input: {
  params: ImageGenerationRequestParams;
  callbackUrl: string;
}): Promise<ProviderCreateResult> {
  const apiKey = process.env.KIE_API_KEY?.trim();
  if (!apiKey) {
    return {
      outcome: "rejected",
      retryable: false,
      code: "kie_api_key_missing",
      message: "KIE API key is not configured",
    };
  }

  const model = getKieFallbackModel(input.params);
  const providerInput: Record<string, unknown> = {
    prompt: input.params.prompt,
    output_format: "png",
    image_size: input.params.aspectRatio,
    nsfw_checker: true,
  };
  if (model === KIE_NANO_BANANA_EDIT_MODEL) {
    providerInput.image_urls = input.params.publicImageUrls;
  }

  let response: Response;
  try {
    response = await fetch(KIE_CREATE_TASK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        callBackUrl: input.callbackUrl,
        input: providerInput,
      }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    return {
      outcome: "unknown",
      code: "kie_create_outcome_unknown",
      message: truncate(error),
    };
  }

  if (!response.ok) {
    return {
      outcome: "rejected",
      retryable: isExplicitTransientStatus(response.status),
      code: `kie_http_${response.status}`,
      message: truncate(await response.text()),
    };
  }

  let payload: any;
  try {
    payload = await response.json();
  } catch (error) {
    return {
      outcome: "unknown",
      code: "kie_create_invalid_response",
      message: truncate(error),
    };
  }

  if (payload?.data?.taskId) {
    return {
      outcome: "accepted",
      externalTaskId: String(payload.data.taskId),
    };
  }

  return {
    outcome: "unknown",
    code: "kie_create_missing_task_id",
    message: truncate(payload?.msg || "KIE accepted the request without a task id"),
  };
}

export async function queryKieImageTask(
  externalTaskId: string
): Promise<ProviderTaskStatus> {
  const apiKey = process.env.KIE_API_KEY?.trim();
  if (!apiKey) throw new Error("kie_api_key_missing");

  const response = await fetch(
    `${KIE_RECORD_INFO_URL}?taskId=${encodeURIComponent(externalTaskId)}`,
    {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(20_000),
    }
  );
  if (!response.ok) throw new Error(`kie_query_http_${response.status}`);

  const payload = await response.json();
  if (payload?.code !== 200 || !payload?.data) {
    throw new Error(`kie_query_business_${asText(payload?.code || "unknown")}`);
  }
  return parseKieImageProviderPayload(payload.data, payload?.msg);
}

export function parseKieImageProviderPayload(
  data: any,
  fallbackMessage?: unknown
): ProviderTaskStatus {
  const state = asText(data?.state || "processing");
  const costTime = Number.isFinite(Number(data?.costTime))
    ? Number(data.costTime)
    : undefined;
  if (state === "success") {
    let result: any;
    try {
      result = typeof data.resultJson === "string"
        ? JSON.parse(data.resultJson)
        : data.resultJson;
    } catch {
      result = undefined;
    }
    const resultUrl = Array.isArray(result?.resultUrls)
      ? result.resultUrls[0]
      : undefined;
    if (!resultUrl) {
      return {
        status: "failed",
        rawState: "success_without_result",
        code: "missing_result_url",
        message: "KIE succeeded without a result URL",
        costTime,
      };
    }
    return {
      status: "succeeded",
      rawState: state,
      resultUrl: String(resultUrl),
      costTime,
    };
  }
  if (state === "fail" || state === "failed") {
    return {
      status: "failed",
      rawState: state,
      code: asText(data?.failCode || "provider_failed"),
      message: truncate(data?.failMsg || fallbackMessage || "KIE generation failed"),
      costTime,
    };
  }
  return { status: "processing", rawState: state, costTime };
}
