import { NextRequest, NextResponse } from "next/server";

const MAX_BODY_BYTES = 4_096;
const RATE_LIMIT_PER_MINUTE = 120;
const MAX_ERROR_MESSAGE_LENGTH = 300;

const TOOLS = new Set([
  "background_removal",
  "object_removal",
  "watermark_removal",
]);
const EVENT_TYPES = new Set(["attempt_failed", "local_exhausted"]);
const PHASES = new Set([
  "inference",
  "runtime_init",
  "model_load",
  "source_decode",
  "mask_decode",
  "output_encode",
]);
const ERROR_CODES = new Set([
  "inference_timeout",
  "wasm_unavailable",
  "worker_unavailable",
  "worker_crashed",
  "worker_message_error",
  "model_integrity_failed",
  "model_load_failed",
  "image_load_failed",
  "mask_load_failed",
  "memory_exhausted",
  "invalid_output",
  "browser_api_unavailable",
  "inference_failed",
]);
const MODEL_VERSIONS = new Set([
  "u2netp-309c8469",
  "migan_pipeline_v2-28079181",
]);

type RateLimitEntry = { minute: number; count: number };
const rateLimit = new Map<string, RateLimitEntry>();

function getRateLimitKey(req: NextRequest) {
  return (
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

function withinRateLimit(key: string) {
  const minute = Math.floor(Date.now() / 60_000);
  const current = rateLimit.get(key);
  if (!current || current.minute !== minute) {
    rateLimit.set(key, { minute, count: 1 });
    if (rateLimit.size > 2_000) rateLimit.clear();
    return true;
  }
  if (current.count >= RATE_LIMIT_PER_MINUTE) return false;
  current.count += 1;
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function boundedInteger(value: unknown, min: number, max: number) {
  return Number.isInteger(value) && Number(value) >= min && Number(value) <= max
    ? Number(value)
    : undefined;
}

function sanitizeMessage(value: unknown) {
  if (typeof value !== "string") return undefined;
  return value
    .replace(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi, "[image-data]")
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi, "[email]")
    .replace(/\b[a-z0-9_-]{80,}\b/gi, "[redacted]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, MAX_ERROR_MESSAGE_LENGTH);
}

function userAgentFamily(value: string | null) {
  const userAgent = (value || "").toLowerCase();
  const browser = userAgent.includes("edg/")
    ? "edge"
    : userAgent.includes("firefox/")
      ? "firefox"
      : userAgent.includes("chrome/") || userAgent.includes("crios/")
        ? "chrome"
        : userAgent.includes("safari/")
          ? "safari"
          : "other";
  const device = /mobile|android|iphone|ipad/.test(userAgent)
    ? "mobile"
    : "desktop";
  return `${browser}_${device}`;
}

export async function POST(req: NextRequest) {
  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ success: false }, { status: 413 });
  }

  const rateLimitKey = getRateLimitKey(req);
  if (!withinRateLimit(rateLimitKey)) {
    return NextResponse.json({ success: false }, { status: 429 });
  }

  let body: unknown;
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return NextResponse.json({ success: false }, { status: 413 });
    }
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }

  if (!isRecord(body) || !isRecord(body.capabilities)) {
    return NextResponse.json({ success: false }, { status: 400 });
  }

  const processingId =
    typeof body.processing_id === "string" &&
    /^[a-z0-9_-]{12,160}$/i.test(body.processing_id)
      ? body.processing_id
      : undefined;
  const tool =
    typeof body.tool === "string" && TOOLS.has(body.tool)
      ? body.tool
      : undefined;
  const eventType =
    typeof body.event_type === "string" && EVENT_TYPES.has(body.event_type)
      ? body.event_type
      : undefined;
  const phase =
    typeof body.phase === "string" && PHASES.has(body.phase)
      ? body.phase
      : undefined;
  const errorCode =
    typeof body.error_code === "string" && ERROR_CODES.has(body.error_code)
      ? body.error_code
      : undefined;
  const modelVersion =
    typeof body.model_version === "string" &&
    MODEL_VERSIONS.has(body.model_version)
      ? body.model_version
      : undefined;
  const attempt = boundedInteger(body.attempt, 1, 5);
  const maxAttempts = boundedInteger(body.max_attempts, 1, 5);
  const durationMs = boundedInteger(body.duration_ms, 0, 600_000);
  const sourceBytes =
    body.source_bytes === undefined
      ? undefined
      : boundedInteger(body.source_bytes, 0, 200 * 1024 * 1024);

  if (
    !processingId ||
    !tool ||
    !eventType ||
    !phase ||
    !errorCode ||
    !modelVersion ||
    attempt === undefined ||
    maxAttempts === undefined ||
    durationMs === undefined
  ) {
    return NextResponse.json({ success: false }, { status: 400 });
  }

  const capabilities = body.capabilities;
  const diagnostic = {
    requestId: crypto.randomUUID().slice(0, 8),
    processingId,
    tool,
    eventType,
    phase,
    errorCode,
    errorMessage: sanitizeMessage(body.error_message),
    attempt,
    maxAttempts,
    durationMs,
    sourceBytes,
    modelVersion,
    runtime: "onnxruntime-web-wasm",
    capabilities: {
      worker: capabilities.worker === true,
      wasm: capabilities.wasm === true,
      offscreenCanvas: capabilities.offscreen_canvas === true,
      imageBitmap: capabilities.image_bitmap === true,
      indexedDb: capabilities.indexed_db === true,
      deviceMemoryGb: boundedInteger(capabilities.device_memory_gb, 0, 64),
      hardwareConcurrency: boundedInteger(
        capabilities.hardware_concurrency,
        0,
        256,
      ),
    },
    country: (req.headers.get("cf-ipcountry") || "unknown").slice(0, 8),
    userAgentFamily: userAgentFamily(req.headers.get("user-agent")),
    at: new Date().toISOString(),
  };

  console.warn("[BrowserProcessingDiagnostic]", diagnostic);
  return new NextResponse(null, { status: 204 });
}
