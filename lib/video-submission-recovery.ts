import { imageSubmissionEndpoints, videoSubmissionEndpoints } from './generation-recovery-endpoints';
/** Read-only recovery. A lost response never triggers another generation POST. */
export async function recoverVideoSubmission(endpoint: string, requestId: string, signal?: AbortSignal | null): Promise<Response | null> {
  const kind = imageSubmissionEndpoints.has(endpoint) ? 'image' : videoSubmissionEndpoints.has(endpoint) ? 'video' : null;
  if (!kind) return null;
  for (const delay of [0, 3000, 8000, 15000, 15000, 15000, 15000, 15000]) {
    if (signal?.aborted) return null;
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    if (signal?.aborted) return null;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, 8000);
    try {
      const query = new URLSearchParams({ requestId, endpoint });
      const response = await fetch(`/api/${kind}-submission?${query}`, {
        cache: "no-store", signal: controller.signal,
      });
      if (response.status === 401 || response.status === 403) return null;
      const result = await response.json();
      if (response.ok && result.found === true && result.response &&
          Number.isInteger(result.responseStatus) && result.responseStatus >= 200 && result.responseStatus <= 599) {
        return new Response(JSON.stringify(result.response), { status: result.responseStatus, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
      }
    } catch { /* A failed lookup is not evidence that creation failed. */ }
    finally { clearTimeout(timer); signal?.removeEventListener("abort", cancel); }
  }
  return null;
}
