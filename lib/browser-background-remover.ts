"use client";

import {
  createBrowserProcessingId,
  reportBrowserProcessingDiagnostic,
} from "@/lib/browser-processing-telemetry";

const WORKER_TIMEOUT_MS = 60_000;

type BrowserBackgroundInput = Blob | string;

type BrowserModelTier = "full" | "lite";

type BrowserModelPreference = {
  preferredModel: BrowserModelTier;
  reason:
    | "low_memory"
    | "slow_network"
    | "save_data"
    | "mobile_memory_unknown"
    | "desktop_capable";
};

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

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const getModelPreference = (): BrowserModelPreference => {
  const browserNavigator = navigator as Navigator & {
    deviceMemory?: number;
    connection?: {
      effectiveType?: string;
      saveData?: boolean;
    };
  };
  const connection = browserNavigator.connection;

  if (connection?.saveData) {
    return { preferredModel: "lite", reason: "save_data" };
  }
  if (["slow-2g", "2g", "3g"].includes(connection?.effectiveType || "")) {
    return { preferredModel: "lite", reason: "slow_network" };
  }
  if (
    typeof browserNavigator.deviceMemory === "number" &&
    browserNavigator.deviceMemory > 0 &&
    browserNavigator.deviceMemory <= 4
  ) {
    return { preferredModel: "lite", reason: "low_memory" };
  }

  // Safari does not expose deviceMemory. Keep likely phones on the 4.6 MB
  // model instead of making them allocate the 176 MB desktop model blindly.
  if (
    browserNavigator.deviceMemory === undefined &&
    window.matchMedia?.("(pointer: coarse)").matches &&
    Math.min(window.screen.width, window.screen.height) < 900
  ) {
    return { preferredModel: "lite", reason: "mobile_memory_unknown" };
  }

  return { preferredModel: "full", reason: "desktop_capable" };
};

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
    worker = new Worker("/workers/background-remover.js", {
      name: "background-remover",
    });
    worker.onmessage = (event: MessageEvent<WorkerResponseMessage>) => {
      const request = pendingRequests.get(event.data.id);
      if (!request) return;

      pendingRequests.delete(event.data.id);
      window.clearTimeout(request.timeoutId);
      if (event.data.ok) {
        request.resolve(event.data.blob);
      } else {
        request.reject(new Error(event.data.error));
      }
    };
    worker.onerror = (event) => {
      disposeWorker(event.message || "Background-removal worker crashed");
    };
    worker.onmessageerror = () => {
      disposeWorker("Background-removal worker returned unreadable data");
    };
  }

  return worker;
};

const resolveSourceBlob = async (input: BrowserBackgroundInput) => {
  if (input instanceof Blob) return input;

  const response = await fetch(input, {
    mode: "cors",
    credentials: "omit",
    cache: "force-cache",
  });
  if (!response.ok) {
    throw new Error(`Unable to load source image (${response.status})`);
  }
  return response.blob();
};

const runWorker = async (
  source: Blob,
  modelPreference: BrowserModelPreference,
) => {
  const activeWorker = getWorker();
  const id = `background-remover-${Date.now()}-${requestSequence += 1}`;

  return new Promise<Blob>((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      pendingRequests.delete(id);
      disposeWorker();
      reject(new Error("Browser background removal timed out"));
    }, WORKER_TIMEOUT_MS);

    pendingRequests.set(id, { resolve, reject, timeoutId });
    activeWorker.postMessage({ id, source, ...modelPreference });
  });
};

const runWithRetries = async (
  input: BrowserBackgroundInput,
  maxAttempts: number,
) => {
  let lastError: unknown;
  const processingId = createBrowserProcessingId("background_removal");
  const runStartedAt = performance.now();
  const modelPreference = getModelPreference();

  console.info("[BrowserBackgroundRemover] model preference selected", {
    ...modelPreference,
  });

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const attemptStartedAt = performance.now();
    console.info("[BrowserBackgroundRemover] local attempt started", {
      attempt,
      maxAttempts,
      sourceType: input instanceof Blob ? "file" : "url",
      sourceBytes: input instanceof Blob ? input.size : undefined,
    });
    try {
      const source = await resolveSourceBlob(input);
      const result = await runWorker(source, modelPreference);
      if (result.size === 0) throw new Error("Browser result was empty");
      console.info("[BrowserBackgroundRemover] local attempt succeeded", {
        attempt,
        durationMs: Math.round(performance.now() - attemptStartedAt),
        outputBytes: result.size,
      });
      return result;
    } catch (error) {
      lastError = error;
      disposeWorker();
      const durationMs = Math.round(performance.now() - attemptStartedAt);
      console.warn("[BrowserBackgroundRemover] local attempt failed", {
        attempt,
        maxAttempts,
        durationMs,
        error: getErrorMessage(error),
      });
      reportBrowserProcessingDiagnostic({
        processingId,
        tool: "background_removal",
        eventType: "attempt_failed",
        attempt,
        maxAttempts,
        durationMs,
        sourceBytes: input instanceof Blob ? input.size : undefined,
        error,
      });
    }
  }

  reportBrowserProcessingDiagnostic({
    processingId,
    tool: "background_removal",
    eventType: "local_exhausted",
    attempt: maxAttempts,
    maxAttempts,
    durationMs: Math.round(performance.now() - runStartedAt),
    sourceBytes: input instanceof Blob ? input.size : undefined,
    error: lastError,
  });

  throw new Error(
    `Browser background removal failed after ${maxAttempts} attempts: ${getErrorMessage(lastError)}`,
  );
};

/**
 * Runs requests one at a time so a mobile browser never holds several ONNX
 * sessions and full-resolution canvases in memory at once.
 */
export const removeBackgroundInBrowser = (
  input: BrowserBackgroundInput,
  maxAttempts = 2,
) => {
  const task = processingQueue.then(() => runWithRetries(input, maxAttempts));
  processingQueue = task.catch(() => undefined);
  return task;
};
