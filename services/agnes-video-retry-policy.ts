export const AGNES_VIDEO_RETRY_LIMIT = 1;

const AGNES_RATE_LIMIT_BACKOFF_MS = 13_000;
const AGNES_UNAVAILABLE_BACKOFF_MS = 3_000;
const AGNES_RATE_LIMIT_JITTER_MS = 3_000;
const AGNES_UNAVAILABLE_JITTER_MS = 2_000;

export function parseRetryAfterMs(
  value: string | null | undefined,
  nowMs = Date.now(),
) {
  const normalized = value?.trim();
  if (!normalized) return undefined;

  const seconds = Number(normalized);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds * 1_000);
  }

  const retryAtMs = Date.parse(normalized);
  if (!Number.isFinite(retryAtMs)) return undefined;
  return Math.max(0, retryAtMs - nowMs);
}

export function getAgnesRetryJitterMs(
  status: number | undefined,
  random = Math.random,
) {
  const maxJitterMs =
    status === 429
      ? AGNES_RATE_LIMIT_JITTER_MS
      : status === 503
        ? AGNES_UNAVAILABLE_JITTER_MS
        : 0;
  return Math.round(Math.max(0, Math.min(1, random())) * maxJitterMs);
}

export function resolveAgnesRetryDelayMs(input: {
  status?: number;
  retryAfterMs?: number;
  jitterMs?: number;
}) {
  const providerDelayMs = Math.max(0, input.retryAfterMs || 0);
  const minimumDelayMs =
    input.status === 429
      ? AGNES_RATE_LIMIT_BACKOFF_MS
      : input.status === 503
        ? AGNES_UNAVAILABLE_BACKOFF_MS
        : 0;
  const maxJitterMs =
    input.status === 429
      ? AGNES_RATE_LIMIT_JITTER_MS
      : input.status === 503
        ? AGNES_UNAVAILABLE_JITTER_MS
        : 0;
  const jitterMs = Math.max(0, Math.min(maxJitterMs, input.jitterMs || 0));
  return Math.max(providerDelayMs, minimumDelayMs) + jitterMs;
}
