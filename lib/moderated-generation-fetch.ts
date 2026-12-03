import { videoBrowserSignalHeaders } from './video-browser-signal-headers';
import { recoverVideoSubmission } from "./video-submission-recovery";

/** Repeats ONLY an explicit pre-generation moderation_pending response.
 * Network errors / unknown provider submissions are never automatically retried.
 */
export async function moderatedGenerationFetch(url: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(videoBrowserSignalHeaders())) headers.set(name, value);
  if (!headers.has('x-generation-request-id')) {
    let id: string | undefined;
    try { id = typeof init.body === 'string' ? JSON.parse(init.body).client_request_id : undefined; } catch {}
    headers.set('x-generation-request-id', id || crypto.randomUUID());
  }
  const deadline = Date.now() + 150000;
  while (true) {
    let response: Response;
    try {
      response = await fetch(url, { ...init, headers });
    } catch (error) {
      const recovered = await recoverVideoSubmission(url, headers.get('x-generation-request-id')!, init.signal);
      if (recovered) return recovered;
      throw error;
    }
    const parsed = await response.clone().json().catch(() => null);
    if ([500, 502, 503, 504].includes(response.status) || (response.ok && response.status !== 202 && (!parsed || (parsed.success !== false && !(parsed.generation_id || parsed.task_id || parsed.taskId)))) || parsed?.error === 'generation_submission_pending') {
      const recovered = await recoverVideoSubmission(url, headers.get('x-generation-request-id')!, init.signal);
      if (recovered) return recovered;
    }
    if (response.status !== 202) return response;
    const result = await response.clone().json().catch(() => null);
    if (result?.error !== 'moderation_pending' || Date.now() >= deadline) return response;
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
}
