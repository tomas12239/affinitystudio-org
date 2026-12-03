/** Read selected image bytes before transport; hashing remains optional. */
export class UploadFileReadError extends Error {
  readonly code = "upload_file_unreadable";
  readonly client_phase = "file_read";
  readonly exception_name: string;
  constructor(cause: unknown) {
    super("upload_file_unreadable", { cause });
    this.name = "UploadFileReadError";
    this.exception_name = cause instanceof Error ? cause.name : "UnknownError";
  }
}
const snapshots = new WeakMap<File, Promise<File>>();
export function readableUploadFile(file: File): Promise<File> {
  let pending = snapshots.get(file);
  if (!pending) {
    pending = (async () => {
      let bytes: ArrayBuffer;
      try { bytes = await file.arrayBuffer(); }
      catch (cause) {
        const error = new UploadFileReadError(cause);
        try { console.warn("[UPLOAD_DIAGNOSTIC]", { client_phase: error.client_phase,
          exception_name: error.exception_name, error_code: error.code, file_bytes: file.size, mime: file.type }); } catch {}
        throw error;
      }
      const snapshot = new File([bytes], file.name, { type: file.type, lastModified: file.lastModified });
      snapshots.set(snapshot, Promise.resolve(snapshot));
      return snapshot;
    })();
    snapshots.set(file, pending);
    // A failed read must not permanently poison the same File object.
    void pending.catch(() => snapshots.delete(file));
  }
  return pending;
}
const keys = new WeakMap<File, Promise<string>>();
export async function uploadFileFingerprint(file: File, scope = ""): Promise<string> {
  const snapshot = await readableUploadFile(file);
  let pending = keys.get(snapshot);
  if (!pending) {
    pending = (async () => {
      try {
        const digest = await crypto.subtle.digest("SHA-256", await snapshot.arrayBuffer());
        return "content-v3:" + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
      } catch { return `uncached:${Date.now()}:${Math.random()}`; }
    })();
    keys.set(snapshot, pending);
  }
  return JSON.stringify([scope, await pending]);
}
