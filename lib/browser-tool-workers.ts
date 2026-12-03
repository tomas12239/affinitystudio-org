"use client";

type WorkerKind = "background" | "watermark";
type ModelPreference = "full" | "lite";
export type BrowserWorkerResult = { blob: Blob; modelTier: string; runtimeWarm: boolean };
type Pending = { resolve: (result: BrowserWorkerResult) => void; reject: (error: Error) => void; timer: number };
type FailureReporter = (error: Error, attempt: number) => void;

const pending = new Map<string, Pending>();
const workers: Partial<Record<WorkerKind, Worker>> = {};
let sequence = 0;
let queue: Promise<unknown> = Promise.resolve();

function dispose(kind: WorkerKind, message: string) {
  workers[kind]?.terminate();
  delete workers[kind];
  for (const [id, request] of pending) {
    if (!id.startsWith(`${kind}-`)) continue;
    clearTimeout(request.timer);
    request.reject(new Error(message));
    pending.delete(id);
  }
}

function workerFor(kind: WorkerKind) {
  if (typeof Worker === "undefined" || typeof WebAssembly === "undefined") {
    throw new Error("This browser cannot run local image processing");
  }
  if (workers[kind]) return workers[kind];
  const path = kind === "background" ? "/workers/browser-image-tools-background-remover.js" : "/workers/browser-image-tools-image-cleanup.js";
  const worker = new Worker(path, { name: `whisk-${kind}` });
  worker.onmessage = (event: MessageEvent<{ id: string; ok: boolean; blob?: Blob; modelTier?: string; runtimeWarm?: boolean; error?: string }>) => {
    const request = pending.get(event.data.id);
    if (!request) return;
    clearTimeout(request.timer);
    pending.delete(event.data.id);
    if (event.data.ok && event.data.blob?.size) request.resolve({ blob: event.data.blob, modelTier: event.data.modelTier || kind, runtimeWarm: event.data.runtimeWarm === true });
    else request.reject(new Error(event.data.error || "Browser processing failed"));
  };
  worker.onerror = (event) => dispose(kind, event.message || "Image worker crashed");
  worker.onmessageerror = () => dispose(kind, "Image worker returned unreadable data");
  workers[kind] = worker;
  return worker;
}

function backgroundPreference(): { preferredModel: ModelPreference; reason: string } {
  const device = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { effectiveType?: string; saveData?: boolean };
  };
  if (device.connection?.saveData) return { preferredModel: "lite", reason: "save_data" };
  if (["slow-2g", "2g", "3g"].includes(device.connection?.effectiveType || "")) {
    return { preferredModel: "lite", reason: "slow_network" };
  }
  if (typeof device.deviceMemory === "number" && device.deviceMemory > 0 && device.deviceMemory <= 4) return { preferredModel: "lite", reason: "low_memory" };
  if (device.deviceMemory === undefined && window.matchMedia?.("(pointer: coarse)").matches && Math.min(window.screen.width, window.screen.height) < 900) {
    return { preferredModel: "lite", reason: "mobile_memory_unknown" };
  }
  return { preferredModel: "full", reason: "desktop_capable" };
}

function post(kind: WorkerKind, payload: Record<string, unknown>, timeoutMs: number): Promise<BrowserWorkerResult> {
  const worker = workerFor(kind);
  const id = `${kind}-${Date.now()}-${++sequence}`;
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pending.delete(id);
      dispose(kind, "Browser processing timed out");
      reject(new Error("Browser processing timed out"));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    worker.postMessage({ id, ...payload });
  });
}

async function withRetry(kind: WorkerKind, payload: Record<string, unknown>, timeoutMs: number, onFailure?: FailureReporter) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await post(kind, payload, timeoutMs);
    } catch (error) {
      lastError = error;
      onFailure?.(error instanceof Error ? error : new Error(String(error)), attempt + 1);
      dispose(kind, error instanceof Error ? error.message : "Image worker failed");
    }
  }
  throw lastError;
}

function serial<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work);
  queue = result.catch(() => undefined);
  return result;
}

export function removeBackgroundLocally(source: Blob, onFailure?: FailureReporter) {
  return serial(() => withRetry("background", { source, ...backgroundPreference() }, 60_000, onFailure));
}

export function removeWatermarkLocally(source: Blob, mask: Blob, onFailure?: FailureReporter) {
  return serial(() => withRetry("watermark", { source, mask, operation: "watermark_removal" }, 120_000, onFailure));
}
