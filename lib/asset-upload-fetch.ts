import { uploadRetryDelay } from "./upload-retry-delay";
import { readableUploadFile } from "./upload-file-snapshot";
/** Only for non-billable asset uploads. Never use for generation POSTs. */
export async function fetchAssetUpload(
  url: string,
  init: RequestInit,
): Promise<Response> {
  if (!/^\/api\/upload-(image|video-asset|generation-images|audio)\/?$/.test(url)) {
    throw new Error("invalid_upload_endpoint");
  }
  if (init.body instanceof FormData) {
    const body = new FormData();
    for (const [key, value] of init.body.entries()) {
      // Image assets are bounded by the existing input validation. Avoid copying large videos.
      body.append(key, typeof value !== "string" && value.type.startsWith("image/")
        ? await readableUploadFile(value) : value);
    }
    init = { ...init, body };
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (init.signal?.aborted) throw init.signal.reason || new DOMException("Aborted", "AbortError");
    const controller = new AbortController();
    const cancel = () => controller.abort(init.signal?.reason);
    init.signal?.addEventListener("abort", cancel, { once: true });
    const timeout = setTimeout(() => controller.abort(), attempt === 0 ? 40_000 : 60_000);
    let clientPhase = "request_send";
    let retry = false;
    let retryDelayMs = 750;
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      const delay = uploadRetryDelay(response);
      retry = attempt === 0 && delay !== null;
      retryDelayMs = delay ?? 750;
      if (!retry) {
        // Keep the timeout active until the small upload receipt is fully read.
        // The caller still receives its original readable response.
        clientPhase = "response_read";
        const text = await response.clone().text();
        if (response.ok) {
          clientPhase = "response_parse";
          JSON.parse(text);
        }
        return response;
      }
      // Release the failed response before the next request.
      await response.body?.cancel().catch(() => undefined);
    } catch (error) {
      try { console.warn("[UPLOAD_DIAGNOSTIC]", { client_phase: clientPhase, retry_no: attempt + 1,
        exception_name: error instanceof Error ? error.name : "UnknownError",
        browser_online: typeof navigator === "undefined" ? undefined : Number(navigator.onLine) }); } catch {}

      if (init.signal?.aborted) throw error;
      const transient = controller.signal.aborted || error instanceof TypeError || (error instanceof Error && ["NetworkError", "TimeoutError"].includes(error.name));
      if (attempt !== 0 || !transient) throw error;
      retry = true;
    } finally {
      clearTimeout(timeout);
      init.signal?.removeEventListener("abort", cancel);
    }
    if (retry) {
      await new Promise<void>((resolve, reject) => {
        const cancelDelay = () => { clearTimeout(timer); init.signal?.removeEventListener("abort", cancelDelay); reject(init.signal?.reason); };
        const timer = setTimeout(() => {
          init.signal?.removeEventListener("abort", cancelDelay);
          resolve();
        }, retryDelayMs);
        init.signal?.addEventListener("abort", cancelDelay, { once: true });
        if (init.signal?.aborted) cancelDelay();
      });
    }
  }
  throw new Error("upload_failed");
}
