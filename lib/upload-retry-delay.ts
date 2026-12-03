/** Bounded retry policy for non-billable uploads only. null means no auto retry. */
export function uploadRetryDelay(response: Response): number | null {
  if (![408, 429, 500, 502, 503, 504].includes(response.status)) return null;
  const header = response.headers.get("retry-after");
  if (header !== null) {
    const seconds = Number(header);
    const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
    // Leave long server cooldowns to a deliberate later retry; never retry early.
    if (Number.isFinite(delay)) return delay > 10_000 ? null : Math.max(750, delay);
  }
  return response.status === 429 ? 1_500 : 750;
}
