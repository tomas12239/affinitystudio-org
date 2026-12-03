"use client";

import { trackAnalyticsEvent } from "@/lib/analytics";

export type BrowserProcessingTool =
  | "background_removal"
  | "object_removal"
  | "watermark_removal";

export type BrowserProcessingEventType =
  | "attempt_failed"
  | "local_exhausted";

type DiagnosticInput = {
  processingId: string;
  tool: BrowserProcessingTool;
  eventType: BrowserProcessingEventType;
  attempt: number;
  maxAttempts: number;
  durationMs: number;
  sourceBytes?: number;
  error: unknown;
};

const MAX_ERROR_MESSAGE_LENGTH = 300;

const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const sanitizeErrorMessage = (error: unknown) =>
  getErrorMessage(error)
    .replace(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi, "[image-data]")
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi, "[email]")
    .replace(/\b[a-z0-9_-]{80,}\b/gi, "[redacted]")
    .slice(0, MAX_ERROR_MESSAGE_LENGTH);

export function classifyBrowserProcessingError(error: unknown) {
  const message = getErrorMessage(error).toLowerCase();

  if (message.includes("timed out") || message.includes("timeout")) {
    return { errorCode: "inference_timeout", phase: "inference" };
  }
  if (message.includes("webassembly") || message.includes("wasm")) {
    return { errorCode: "wasm_unavailable", phase: "runtime_init" };
  }
  if (message.includes("worker") && message.includes("unavailable")) {
    return { errorCode: "worker_unavailable", phase: "runtime_init" };
  }
  if (message.includes("worker") && message.includes("crash")) {
    return { errorCode: "worker_crashed", phase: "inference" };
  }
  if (message.includes("unreadable")) {
    return { errorCode: "worker_message_error", phase: "inference" };
  }
  if (message.includes("integrity")) {
    return { errorCode: "model_integrity_failed", phase: "model_load" };
  }
  if (
    message.includes("model") &&
    (message.includes("load") || message.includes("download"))
  ) {
    return { errorCode: "model_load_failed", phase: "model_load" };
  }
  if (message.includes("source image") || message.includes("decode image")) {
    return { errorCode: "image_load_failed", phase: "source_decode" };
  }
  if (message.includes("mask")) {
    return { errorCode: "mask_load_failed", phase: "mask_decode" };
  }
  if (message.includes("memory") || message.includes("allocation")) {
    return { errorCode: "memory_exhausted", phase: "inference" };
  }
  if (message.includes("empty") || message.includes("invalid output")) {
    return { errorCode: "invalid_output", phase: "output_encode" };
  }
  if (message.includes("canvas") || message.includes("imagebitmap")) {
    return { errorCode: "browser_api_unavailable", phase: "runtime_init" };
  }

  return { errorCode: "inference_failed", phase: "inference" };
}

export function createBrowserProcessingId(tool: BrowserProcessingTool) {
  try {
    return `${tool}-${crypto.randomUUID()}`;
  } catch {
    return `${tool}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}

function collectCapabilities() {
  const navigatorWithMemory = navigator as Navigator & { deviceMemory?: number };
  return {
    worker: typeof Worker !== "undefined",
    wasm: typeof WebAssembly !== "undefined",
    offscreen_canvas: typeof OffscreenCanvas !== "undefined",
    image_bitmap: typeof createImageBitmap !== "undefined",
    indexed_db: typeof indexedDB !== "undefined",
    device_memory_gb: navigatorWithMemory.deviceMemory,
    hardware_concurrency: navigator.hardwareConcurrency,
  };
}

function durationBucket(durationMs: number) {
  if (durationMs < 1_000) return "under_1s";
  if (durationMs < 5_000) return "1_to_5s";
  if (durationMs < 15_000) return "5_to_15s";
  if (durationMs < 60_000) return "15_to_60s";
  return "60s_plus";
}

export function reportBrowserProcessingDiagnostic(input: DiagnosticInput) {
  if (typeof window === "undefined") return;

  const classified = classifyBrowserProcessingError(input.error);
  const capabilities = collectCapabilities();
  const modelVersion =
    input.tool === "background_removal"
      ? "u2netp-309c8469"
      : "migan_pipeline_v2-28079181";
  const payload = {
    processing_id: input.processingId,
    tool: input.tool,
    event_type: input.eventType,
    phase: classified.phase,
    error_code: classified.errorCode,
    error_message: sanitizeErrorMessage(input.error),
    attempt: input.attempt,
    max_attempts: input.maxAttempts,
    duration_ms: Math.max(0, Math.round(input.durationMs)),
    source_bytes: input.sourceBytes,
    model_version: modelVersion,
    capabilities,
  };

  trackAnalyticsEvent("BrowserProcessingDiagnostic", {
    tool: payload.tool,
    event_type: payload.event_type,
    phase: payload.phase,
    error_code: payload.error_code,
    attempt: payload.attempt,
    max_attempts: payload.max_attempts,
    duration_bucket: durationBucket(payload.duration_ms),
    model_version: modelVersion,
    wasm: capabilities.wasm,
    offscreen_canvas: capabilities.offscreen_canvas,
  });

  const body = JSON.stringify(payload);
  const sent =
    typeof navigator.sendBeacon === "function" &&
    navigator.sendBeacon(
      "/api/browser-processing-log",
      new Blob([body], { type: "application/json" }),
    );
  if (!sent) {
    void fetch("/api/browser-processing-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {
      // Diagnostics must never interrupt image processing or provider fallback.
    });
  }
}
