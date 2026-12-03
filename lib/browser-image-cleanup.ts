"use client";

import {
  createBrowserProcessingId,
  reportBrowserProcessingDiagnostic,
} from "@/lib/browser-processing-telemetry";

const WORKER_TIMEOUT_MS = 120_000;

export type BrowserImageCleanupOperation =
  | "object_removal"
  | "watermark_removal";

type WorkerSuccessMessage = {
  id: string;
  ok: true;
  blob: Blob;
};

type WorkerErrorMessage = {
  id: string;
  ok: false;
  error: string;
};

type WorkerResponseMessage = WorkerSuccessMessage | WorkerErrorMessage;

type PendingRequest = {
  resolve: (blob: Blob) => void;
  reject: (error: Error) => void;
  timeoutId: number;
};

let worker: Worker | undefined;
let requestSequence = 0;
let processingQueue: Promise<unknown> = Promise.resolve();
const pendingRequests = new Map<string, PendingRequest>();

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const rejectPendingRequests = (message: string) => {
  pendingRequests.forEach(({ reject, timeoutId }) => {
    window.clearTimeout(timeoutId);
    reject(new Error(message));
  });
  pendingRequests.clear();
};

const disposeWorker = (reason?: string) => {
  worker?.terminate();
  worker = undefined;
  if (reason) rejectPendingRequests(reason);
};

const getWorker = () => {
  if (typeof window === "undefined" || typeof Worker === "undefined") {
    throw new Error("Browser workers are unavailable");
  }
  if (typeof WebAssembly === "undefined") {
    throw new Error("WebAssembly is unavailable");
  }

  if (!worker) {
    worker = new Worker("/workers/image-cleanup.js", {
      name: "image-cleanup",
    });
    worker.onmessage = (event: MessageEvent<WorkerResponseMessage>) => {
      const request = pendingRequests.get(event.data.id);
      if (!request) return;

      pendingRequests.delete(event.data.id);
      window.clearTimeout(request.timeoutId);
      if (event.data.ok) request.resolve(event.data.blob);
      else request.reject(new Error(event.data.error));
    };
    worker.onerror = (event) => {
      disposeWorker(event.message || "Image-cleanup worker crashed");
    };
    worker.onmessageerror = () => {
      disposeWorker("Image-cleanup worker returned unreadable data");
    };
  }

  return worker;
};

const dataUrlToBlob = async (dataUrl: string) => {
  const response = await fetch(dataUrl);
  if (!response.ok) throw new Error("Unable to read cleanup mask");
  return response.blob();
};

const runWorker = async (
  source: Blob,
  maskDataUrl: string,
  operation: BrowserImageCleanupOperation,
) => {
  const activeWorker = getWorker();
  const mask = await dataUrlToBlob(maskDataUrl);
  const id = `image-cleanup-${Date.now()}-${requestSequence += 1}`;

  return new Promise<Blob>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      pendingRequests.delete(id);
      disposeWorker();
      reject(new Error("Browser image cleanup timed out"));
    }, WORKER_TIMEOUT_MS);

    pendingRequests.set(id, { resolve, reject, timeoutId });
    activeWorker.postMessage({ id, source, mask, operation });
  });
};

const runWithRetries = async (
  source: Blob,
  maskDataUrl: string,
  operation: BrowserImageCleanupOperation,
  maxAttempts: number,
) => {
  let lastError: unknown;
  const processingId = createBrowserProcessingId(operation);
  const runStartedAt = performance.now();

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const startedAt = performance.now();
    console.info("[BrowserImageCleanup] local attempt started", {
      operation,
      attempt,
      maxAttempts,
      sourceBytes: source.size,
    });
    try {
      const result = await runWorker(source, maskDataUrl, operation);
      if (!result.size) throw new Error("Browser result was empty");
      console.info("[BrowserImageCleanup] local attempt succeeded", {
        operation,
        attempt,
        durationMs: Math.round(performance.now() - startedAt),
        outputBytes: result.size,
      });
      return result;
    } catch (error) {
      lastError = error;
      disposeWorker();
      const durationMs = Math.round(performance.now() - startedAt);
      console.warn("[BrowserImageCleanup] local attempt failed", {
        operation,
        attempt,
        maxAttempts,
        durationMs,
        error: errorMessage(error),
      });
      reportBrowserProcessingDiagnostic({
        processingId,
        tool: operation,
        eventType: "attempt_failed",
        attempt,
        maxAttempts,
        durationMs,
        sourceBytes: source.size,
        error,
      });
    }
  }

  reportBrowserProcessingDiagnostic({
    processingId,
    tool: operation,
    eventType: "local_exhausted",
    attempt: maxAttempts,
    maxAttempts,
    durationMs: Math.round(performance.now() - runStartedAt),
    sourceBytes: source.size,
    error: lastError,
  });

  throw new Error(
    `Browser image cleanup failed after ${maxAttempts} attempts: ${errorMessage(lastError)}`,
  );
};

/**
 * Serial execution keeps the 28 MB model session and full-resolution image
 * tensors from multiplying browser memory when a mobile user submits a batch.
 */
export const cleanUpImageInBrowser = (
  source: Blob,
  maskDataUrl: string,
  operation: BrowserImageCleanupOperation,
  maxAttempts = 2,
) => {
  const task = processingQueue.then(() =>
    runWithRetries(source, maskDataUrl, operation, maxAttempts),
  );
  processingQueue = task.catch(() => undefined);
  return task;
};
