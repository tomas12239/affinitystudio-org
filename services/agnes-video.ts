import { agnesBackoffMs } from "@/services/agnes-backpressure";
import { requireAgnesSubmissionSlot, coolDownAgnesAccount } from "@/services/agnes-video-request-scheduler";

export type AgnesAccountId = "primary" | "secondary";

import { parseRetryAfterMs } from "@/services/agnes-video-retry-policy";

export const AGNES_VIDEO_PROVIDER = "agnes";
export const AGNES_VIDEO_MODEL = "agnes-video-2.5-flash";
export const AGNES_LEGACY_VIDEO_MODEL = "agnes-video-v2.0";
// Persisted adapter family is retained so existing rows and SQL claims stay compatible.
export const AGNES_VIDEO_API_FAMILY = "agnes_video_v20" as const;

const DEFAULT_BASE_URL = "https://apihub.agnes-ai.com";
const REQUEST_TIMEOUT_MS = 30_000;

type AgnesPayload = Record<string, unknown>;

export type AgnesVideoState =
  | "queued"
  | "in_progress"
  | "completed"
  | "failed";

export interface AgnesVideoStatus {
  state: AgnesVideoState;
  taskId?: string;
  videoId?: string;
  url?: string;
  progress?: number;
  seconds?: string;
  size?: string;
  error?: string;
  raw: AgnesPayload;
}

export class AgnesVideoRequestError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly outcomeUnknown = false,
    public readonly retryAfterMs?: number,
    public readonly queueFullRejected = false,
  ) {
    super(message);
    this.name = "AgnesVideoRequestError";
  }
}

export function hasAgnesVideoApiKey(): boolean {
  return Boolean(
    process.env.AGNES_TOKEN_PLAN_API_KEY?.trim() ||
      process.env.AGNES_API_KEY?.trim() ||
      process.env.AGNES_TOKEN_PLAN_BACKUP_API_KEY?.trim(),
  );
}

function config(accountId: AgnesAccountId = "primary") {
  const apiKey = accountId === "secondary"
    ? process.env.AGNES_TOKEN_PLAN_BACKUP_API_KEY?.trim()
    : process.env.AGNES_TOKEN_PLAN_API_KEY?.trim() || process.env.AGNES_API_KEY?.trim();
  if (!apiKey) throw new AgnesVideoRequestError("agnes_api_key_missing");
  return {
    apiKey,
    baseUrl: (process.env.AGNES_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, ""),
  };
}

async function agnesFetch(
  path: string,
  init: RequestInit,
  options: { outcomeUnknownOnNetworkError?: boolean; accountId?: AgnesAccountId } = {},
) {
  const { apiKey, baseUrl } = config(options.accountId);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
      cache: "no-store",
      signal: controller.signal,
    });
    const text = await response.text();
    let payload: AgnesPayload = {};
    if (text) {
      try {
        payload = objectValue(JSON.parse(text));
      } catch {
        payload = { message: text.slice(0, 500) };
      }
    }
    if (!response.ok) {
      const message =
        stringValue(payload.message) ||
        errorText(payload.error) || stringValue(payload.detail) ||
        `agnes_http_${response.status}`;
      const queueFullRejected = response.status === 503 &&
        process.env.AGNES_RETRY_QUEUE_FULL === "true" &&
        /^video queue is full, please retry later(?: \(request id: [^)]+\))?$/i.test(message) &&
        !normalizeAgnesVideoStatus(payload).videoId && !normalizeAgnesVideoStatus(payload).taskId;
      const retryAfterMs = parseRetryAfterMs(response.headers.get("Retry-After"));
      if (response.status === 429 || queueFullRejected) {
        await coolDownAgnesAccount(options.accountId || "primary", agnesBackoffMs(0, retryAfterMs));
      }
      throw new AgnesVideoRequestError(
        message,
        response.status,
        options.outcomeUnknownOnNetworkError === true && !queueFullRejected && (response.status === 408 || response.status >= 500),
        retryAfterMs,
        queueFullRejected,
      );
    }
    return payload;
  } catch (error) {
    if (error instanceof AgnesVideoRequestError) throw error;
    throw new AgnesVideoRequestError(
      error instanceof Error ? error.message : "agnes_network_error",
      undefined,
      options.outcomeUnknownOnNetworkError === true,
    );
  } finally {
    clearTimeout(timeout);
  }
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function numberValue(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function objectValue(value: unknown): AgnesPayload {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as AgnesPayload)
    : {};
}

function unwrapPayload(payload: AgnesPayload) {
  const data = objectValue(payload.data);
  return Object.keys(data).length ? data : payload;
}

function errorText(value: unknown) {
  if (typeof value === "string") return value;
  const error = objectValue(value);
  return (
    stringValue(error.message) ||
    stringValue(error.detail) ||
    stringValue(error.code)
  );
}

export function normalizeAgnesVideoStatus(payload: AgnesPayload): AgnesVideoStatus {
  const data = unwrapPayload(payload);
  const metadata = objectValue(data.metadata);
  const rawState = (stringValue(data.status) || "in_progress").toLowerCase();
  const state: AgnesVideoState =
    rawState === "completed" || rawState === "succeeded" || rawState === "success"
      ? "completed"
      : rawState === "failed" || rawState === "error" || rawState === "canceled"
        ? "failed"
        : rawState === "queued" || rawState === "pending"
          ? "queued"
          : "in_progress";
  return {
    state,
    taskId: stringValue(data.task_id) || stringValue(data.id),
    videoId: stringValue(data.video_id),
    url:
      stringValue(metadata.url) ||
      stringValue(data.url) ||
      stringValue(data.video_url),
    progress: numberValue(data.progress),
    seconds: stringValue(data.seconds),
    size: stringValue(data.size),
    error: errorText(data.error) || stringValue(data.message),
    raw: data,
  };
}

export async function createAgnesVideo(input: {
  prompt: string;
  imageUrls: string[];
  resolution: string;
  aspectRatio: string;
  durationSeconds: number;
  beforeSubmit?: (accountId: AgnesAccountId) => Promise<void>;
}) {
  if (!["480p", "720p"].includes(input.resolution) ||
      !["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"].includes(input.aspectRatio)) {
    throw new AgnesVideoRequestError("unsupported_agnes_video_dimensions", 400);
  }
  if (!Number.isInteger(input.durationSeconds) || input.durationSeconds < 4 || input.durationSeconds > 12) {
    throw new AgnesVideoRequestError("unsupported_agnes_video_duration", 400);
  }
  if (input.imageUrls.length > 2) {
    throw new AgnesVideoRequestError("too_many_images", 400);
  }
  // Legacy 480p tasks may retry at the new provider's fixed 720P tier.
  const payload: AgnesPayload = {
    model: AGNES_VIDEO_MODEL,
    prompt: input.prompt,
    seconds: String(input.durationSeconds),
    size: "720P",
    aspect_ratio: input.aspectRatio,
    mode: input.imageUrls.length ? "keyframe" : "text",
  };
  if (input.imageUrls[0]) payload.first_frame = input.imageUrls[0];
  if (input.imageUrls[1]) payload.last_frame = input.imageUrls[1];

  const primary = config().apiKey;
  const backup = process.env.AGNES_TOKEN_PLAN_BACKUP_API_KEY?.trim();
  const accounts: AgnesAccountId[] = backup && backup !== primary ? ["primary", "secondary"] : ["primary"];
  for (const accountId of accounts) {
    try {
      await requireAgnesSubmissionSlot(accountId);
    } catch (error) {
      if (error instanceof AgnesVideoRequestError && error.status === 429 && accountId !== accounts.at(-1)) continue;
      throw error;
    }
    // Persist account ownership before dispatch, including ambiguous responses.
    // A persistence failure must stop dispatch rather than trying another account.
    await input.beforeSubmit?.(accountId);
    let response: AgnesPayload;
    try {
      response = await agnesFetch("/v1/videos", { method: "POST", body: JSON.stringify(payload) }, { outcomeUnknownOnNetworkError: true, accountId });
    } catch (error) {
      if (error instanceof AgnesVideoRequestError && (error.status === 429 || error.queueFullRejected) && !error.outcomeUnknown && accountId !== accounts.at(-1)) continue;
      throw error;
    }
    const normalized = normalizeAgnesVideoStatus(response);
    if (!normalized.videoId && !normalized.taskId) {
      throw new AgnesVideoRequestError("agnes_create_missing_task_id", 502, true);
    }
    return { ...normalized, videoId: normalized.videoId || normalized.taskId!, taskId: normalized.taskId || normalized.videoId!, request: payload, submissionAttempt: 1, accountId };
  }
  throw new AgnesVideoRequestError("agnes_accounts_rate_limited", 429);

}

export async function getAgnesVideoStatus(videoId: string, legacyTaskId?: string, model: string = AGNES_VIDEO_MODEL, accountId: AgnesAccountId = "primary") {
  try {
    const payload = await agnesFetch(
      `/agnesapi?video_id=${encodeURIComponent(videoId)}&model_name=${encodeURIComponent(model)}`,
      { method: "GET" },
      { accountId },
    );
    return normalizeAgnesVideoStatus(payload);
  } catch (error) {
    if (
      !(error instanceof AgnesVideoRequestError) ||
      error.status !== 404 ||
      !legacyTaskId || model !== AGNES_LEGACY_VIDEO_MODEL
    ) {
      throw error;
    }
    const payload = await agnesFetch(
      `/v1/videos/${encodeURIComponent(legacyTaskId)}`,
      { method: "GET" },
      { accountId },
    );
    return normalizeAgnesVideoStatus(payload);
  }
}
