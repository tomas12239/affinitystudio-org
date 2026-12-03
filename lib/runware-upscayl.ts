import { getUuid } from "@/lib/hash";
import type { UpscaylScale } from "@/lib/upscayl-limits";
import { assertPublicHttpsWebhookBaseUrl } from "@/lib/replicate-create-safety";
import type { ReplicatePrediction } from "@/lib/upscayl-provider";
import { getRunwareCreateRetryDelayMs, RUNWARE_CREATE_MAX_ATTEMPTS } from "@/lib/runware-retry-policy";

export type RunwareUpscaylPrediction = ReplicatePrediction & { code?: string };

export const RUNWARE_UPSCALE_MODEL = "runware:504@1";
const API_URL = "https://api.runware.ai/v1";
const TIMEOUT_MS = 15_000;

async function webhookSignature(generationId: string) {
  const secret = process.env.RUNWARE_UPSCALE_WEBHOOK_SECRET || token();
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = new Uint8Array(await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(generationId),
  ));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function getRunwareUpscaleWebhookUrl(
  generationId: string,
  webhookBaseUrl: string,
) {
  const origin = assertPublicHttpsWebhookBaseUrl(webhookBaseUrl);
  const url = new URL("/api/upscayl/runware-webhook", `${origin}/`);
  url.searchParams.set("generation_id", generationId);
  url.searchParams.set("signature", await webhookSignature(generationId));
  return url.toString();
}

export async function verifyRunwareUpscaleWebhookSignature(
  generationId: string,
  signature: string,
) {
  if (!generationId || !signature) return false;
  const expected = await webhookSignature(generationId);
  if (expected.length !== signature.length) return false;
  let mismatch = 0;
  for (let index = 0; index < expected.length; index += 1) {
    mismatch |= expected.charCodeAt(index) ^ signature.charCodeAt(index);
  }
  return mismatch === 0;
}

type RunwareTask = Record<string, unknown>;

export class RunwareSubmissionRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RunwareSubmissionRejectedError";
  }
}

export class RunwareSubmissionUnknownError extends Error {
  constructor(cause: unknown, readonly taskId: string) {
    super("runware_submission_unknown", { cause });
    this.name = "RunwareSubmissionUnknownError";
  }
}

function token() {
  const value = process.env.RUNWARE_API_KEY;
  if (!value) throw new Error("RUNWARE_API_KEY environment variable is not set");
  return value;
}

function normalizeTask(task: RunwareTask, failed = false): RunwareUpscaylPrediction {
  const id = task.taskUUID;
  if (typeof id !== "string" || !id) {
    throw new Error("Runware returned no task UUID");
  }
  const imageUrl = task.imageURL;
  const status = task.status;
  return {
    id,
    code: typeof task.code === "string" ? task.code : undefined,
    status:
      typeof imageUrl === "string" && imageUrl
        ? "succeeded"
        : failed || status === "error"
          ? "failed"
          : "processing",
    output: typeof imageUrl === "string" ? imageUrl : undefined,
    error: task.message || task.error || task.code,
  };
}

export function parseRunwareResponse(payload: unknown, taskId: string): RunwareUpscaylPrediction {
  if (!payload || typeof payload !== "object") {
    throw new Error("Runware returned an invalid response");
  }
  const body = payload as { data?: unknown; errors?: unknown; taskUUID?: unknown };
  const results = Array.isArray(body.data)
    ? body.data
    : body.data && typeof body.data === "object" ? [body.data] :
      Array.isArray(payload) ? payload : body.taskUUID ? [body] : [];
  const errors = Array.isArray(body.errors)
    ? body.errors
    : body.errors && typeof body.errors === "object" ? [body.errors] : [];
  const matches = [...results, ...errors].filter(
    (item): item is RunwareTask =>
      !!item && typeof item === "object" && item.taskUUID === taskId,
  );
  if (!matches.length) throw new Error("Runware response does not match task UUID");
  const completed = matches.find((item) => typeof item.imageURL === "string");
  const failed = matches.find((item) => item.status === "error" || errors.includes(item));
  return normalizeTask(completed || failed || matches[0], Boolean(failed));
}

function getRetryAfterSeconds(body: unknown): unknown {
  if (!body || typeof body !== "object") return undefined;
  const errors = (body as { errors?: unknown }).errors;
  const first = Array.isArray(errors) ? errors[0] : errors;
  return first && typeof first === "object"
    ? (first as { retryAfter?: unknown }).retryAfter
    : undefined;
}

export async function createRunwareUpscaylPrediction({
  imageUrl,
  scale,
  webhookUrl,
}: {
  imageUrl: string;
  scale: UpscaylScale;
  webhookUrl: string;
}): Promise<RunwareUpscaylPrediction> {
  if (scale !== 2 && scale !== 4) {
    throw new Error("Runware Real-ESRGAN supports only 2x and 4x upscales");
  }
  const apiKey = token();
  for (let attempt = 1; attempt <= RUNWARE_CREATE_MAX_ATTEMPTS; attempt += 1) {
    // A 429 was explicitly rejected, so each new attempt is a new task.
    const taskId = getUuid();
    let response: Response;
    try {
      response = await fetch(API_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([{
          taskType: "upscale",
          taskUUID: taskId,
          model: RUNWARE_UPSCALE_MODEL,
          upscaleFactor: Number(scale),
          inputs: { image: imageUrl },
          outputType: "URL",
          outputFormat: "PNG",
          deliveryMethod: "async",
          webhookURL: webhookUrl,
          includeCost: true,
        }]),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      // The webhook can still attach this task if Runware accepted it.
      throw new RunwareSubmissionUnknownError(error, taskId);
    }
    if (response.status >= 500) {
      throw new RunwareSubmissionUnknownError(`Runware create returned ${response.status}`, taskId);
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      if (response.status >= 400 && response.status < 500) {
        throw new RunwareSubmissionRejectedError(`Runware upscale create rejected (${response.status})`);
      }
      throw new RunwareSubmissionUnknownError("Runware returned an unreadable create response", taskId);
    }
    const retryDelayMs = getRunwareCreateRetryDelayMs(
      response.status,
      attempt,
      response.headers.get("retry-after"),
      getRetryAfterSeconds(body),
    );
    if (retryDelayMs !== null) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      continue;
    }
    let prediction: RunwareUpscaylPrediction;
    try {
      prediction = parseRunwareResponse(body, taskId);
    } catch (error) {
      if (response.status >= 400 && response.status < 500) {
        throw new RunwareSubmissionRejectedError(`Runware upscale create rejected (${response.status})`);
      }
      throw new RunwareSubmissionUnknownError(error, taskId);
    }
    if (!response.ok || prediction.status === "failed") {
      throw new RunwareSubmissionRejectedError(`Runware upscale create failed (${response.status}): ${String(prediction.error || "unknown error")}`);
    }
    return prediction;
  }
  throw new RunwareSubmissionRejectedError("Runware upscale create exceeded retry limit");
}

export async function getRunwareUpscaylPrediction(taskId: string): Promise<RunwareUpscaylPrediction> {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([{ taskType: "getResponse", taskUUID: taskId }]),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status >= 500) throw new Error(`Runware upscale status failed (${response.status})`);
  const prediction = parseRunwareResponse(await response.json(), taskId);
  if (!response.ok && prediction.code !== "taskNotFound") {
    throw new Error(`Runware upscale status failed (${response.status})`);
  }
  return prediction;
}

export async function getRunwareUpscaleTaskDetails(
  taskId: string,
): Promise<RunwareUpscaylPrediction | null> {
  const response = await fetch(API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([{ taskType: "getTaskDetails", taskUUID: taskId }]),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status >= 500) throw new Error(`Runware task details failed (${response.status})`);
  const body = await response.json() as {
    data?: Array<{ taskUUID?: string; response?: unknown }>;
    errors?: Array<{ taskUUID?: string; code?: string }>;
  };
  if (body.errors?.some((item) => item.taskUUID === taskId && item.code === "taskNotFound")) {
    return null;
  }
  if (!response.ok) throw new Error(`Runware task details failed (${response.status})`);
  const details = body.data?.find((item) => item.taskUUID === taskId);
  if (!details) throw new Error("Runware task details did not match task UUID");
  if (details.response) {
    try {
      return parseRunwareResponse(details.response, taskId);
    } catch {
      // The original response can be an async acknowledgment without output.
    }
  }
  return { id: taskId, status: "processing" };
}
