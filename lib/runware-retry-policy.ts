export const RUNWARE_CREATE_MAX_ATTEMPTS = 3;
const MAX_RETRY_WAIT_MS = 2_000;
export const RUNWARE_TASK_NOT_FOUND_GRACE_MS = 45_000;

export function shouldWaitForRunwareTaskRegistration(
  code: string | undefined,
  startedAt: string | undefined,
  nowMs: number,
): boolean {
  if (code !== "taskNotFound") return false;
  const startedMs = Date.parse(startedAt || "");
  return !Number.isFinite(startedMs) || nowMs - startedMs < RUNWARE_TASK_NOT_FOUND_GRACE_MS;
}

// Runware documents HTTP 429 as a request that was not accepted. Other
// failures can have an unknown submission outcome and must not be resent.
export function getRunwareCreateRetryDelayMs(
  status: number,
  attempt: number,
  retryAfterHeader: string | null,
  retryAfterSeconds?: unknown,
): number | null {
  if (status !== 429 || attempt >= RUNWARE_CREATE_MAX_ATTEMPTS) return null;
  const seconds = Number(retryAfterHeader ?? retryAfterSeconds);
  const waitMs = Number.isFinite(seconds) && seconds >= 0
    ? Math.ceil(seconds * 1000)
    : 500 * 2 ** (attempt - 1);
  // A long queue wait is better served immediately by Replicate.
  return waitMs <= MAX_RETRY_WAIT_MS ? waitMs : null;
}
