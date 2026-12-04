"use client";

export type BrowserToolOperation = "upscale" | "background" | "watermark";
export type BrowserToolEventType =
  | "processing_started"
  | "attempt_failed"
  | "processing_completed"
  | "processing_failed";

type EventInput = {
  requestId: string;
  operation: BrowserToolOperation;
  eventType: BrowserToolEventType;
  inputWidth?: number;
  inputHeight?: number;
  outputWidth?: number;
  outputHeight?: number;
  sourceBytes?: number;
  outputBytes?: number;
  durationMs?: number;
  attempt?: number;
  modelTier?: string;
  runtimeWarm?: boolean;
  scale?: 2 | 4;
  outputFormat?: "jpg" | "png" | "webp";
  error?: unknown;
};

let fallbackAnonymousId: string | undefined;

function anonymousId() {
  if (fallbackAnonymousId) return fallbackAnonymousId;
  try {
    const stored = sessionStorage.getItem("affinitystudio-browser-tool-id");
    if (stored && /^[0-9a-f-]{36}$/i.test(stored)) return stored;
    fallbackAnonymousId = crypto.randomUUID();
    sessionStorage.setItem("affinitystudio-browser-tool-id", fallbackAnonymousId);
    return fallbackAnonymousId;
  } catch {
    fallbackAnonymousId = crypto.randomUUID();
    return fallbackAnonymousId;
  }
}

function errorDetails(error: unknown) {
  const raw = error instanceof Error ? error.message : String(error);
  const message = raw.toLowerCase();
  const classification = message.includes("timeout") || message.includes("timed out")
    ? ["inference_timeout", "inference"]
    : message.includes("memory") || message.includes("allocation")
      ? ["memory_exhausted", "inference"]
      : message.includes("integrity")
        ? ["model_integrity_failed", "model_load"]
        : message.includes("model") && (message.includes("load") || message.includes("download"))
          ? ["model_load_failed", "model_load"]
          : message.includes("wasm") || message.includes("webassembly")
            ? ["wasm_unavailable", "runtime_init"]
            : message.includes("worker")
              ? ["worker_failed", "runtime_init"]
              : message.includes("mask")
                ? ["mask_failed", "mask_decode"]
                : message.includes("decode") || message.includes("source image")
                  ? ["image_decode_failed", "source_decode"]
                  : message.includes("too large")
                    ? ["input_too_large", "validation"]
                    : ["processing_failed", "inference"];
  return {
    error_code: classification[0],
    error_phase: classification[1],
    error_message: raw
      .replace(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi, "[image-data]")
      .replace(/https?:\/\/\S+/gi, "[url]")
      .replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi, "[email]")
      .replace(/\b[a-z0-9_-]{80,}\b/gi, "[redacted]")
      .replace(/[\r\n\t]+/g, " ")
      .slice(0, 300),
  };
}

function capabilities() {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    worker: typeof Worker !== "undefined",
    wasm: typeof WebAssembly !== "undefined",
    offscreen_canvas: typeof OffscreenCanvas !== "undefined",
    image_bitmap: typeof createImageBitmap !== "undefined",
    indexed_db: typeof indexedDB !== "undefined",
    mobile_viewport: matchMedia("(max-width: 767px)").matches,
    device_memory_gb: nav.deviceMemory,
    hardware_concurrency: navigator.hardwareConcurrency,
  };
}

export function recordBrowserToolEvent(input: EventInput) {
  if (typeof window === "undefined") return;
  try {
  const body = JSON.stringify({
    event_id: crypto.randomUUID(),
    request_id: input.requestId,
    anonymous_id: anonymousId(),
    operation: input.operation,
    event_type: input.eventType,
    status: input.eventType === "processing_started" ? "processing"
      : input.eventType === "processing_completed" ? "completed" : "failed",
    input_width: input.inputWidth,
    input_height: input.inputHeight,
    output_width: input.outputWidth,
    output_height: input.outputHeight,
    source_bytes: input.sourceBytes,
    output_bytes: input.outputBytes,
    duration_ms: input.durationMs ?? 0,
    attempt: input.attempt,
    model_tier: input.modelTier,
    runtime_warm: input.runtimeWarm,
    scale: input.scale,
    output_format: input.outputFormat,
    ...(input.error === undefined ? {} : errorDetails(input.error)),
    capabilities: capabilities(),
    page_path: location.pathname,
    locale: document.documentElement.lang || "en",
  });
  const sent = typeof navigator.sendBeacon === "function" &&
    navigator.sendBeacon("/api/browser-image-tools/events", new Blob([body], { type: "application/json" }));
  if (!sent) {
    void fetch("/api/browser-image-tools/events", {
      method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true,
    }).catch(() => undefined);
  }
  } catch {
    // Diagnostic delivery must never interrupt image processing.
  }
}
