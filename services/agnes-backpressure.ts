/** All delays are persisted; no sleeping Worker invocations. */
export const AGNES_QUEUE_DEADLINE_MS = 10 * 60_000;
export function agnesBackoffMs(attempt = 0, retryAfterMs = 0) {
  return Math.max(30_000 * 2 ** Math.min(3, Math.max(0, attempt)), retryAfterMs || 0);
}
export function isAgnesQueueState(state?: string | null) {
  return state === "agnes_waiting" || state === "agnes_dispatching";
}
