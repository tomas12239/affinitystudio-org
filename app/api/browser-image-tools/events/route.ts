import { NextRequest, NextResponse } from "next/server";
import { getSupabaseClient, getTableName, getUserUuid } from "@/lib/browser-image-tools-server";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 4096;
const RATE_LIMIT_PER_MINUTE = 120;
const operations = new Set(["upscale", "background", "watermark"]);
const eventTypes = new Set(["processing_started", "attempt_failed", "processing_completed", "processing_failed"]);
const rateLimit = new Map<string, { minute: number; count: number }>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}
function optionalInteger(value: unknown, min: number, max: number) {
  return value === undefined || integer(value, min, max);
}
function optionalText(value: unknown, max: number) {
  return value === undefined || (typeof value === "string" && value.length <= max);
}
function sanitizeMessage(value: unknown) {
  if (typeof value !== "string") return null;
  return value
    .replace(/data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi, "[image-data]")
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi, "[email]")
    .replace(/\b[a-z0-9_-]{80,}\b/gi, "[redacted]")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 300);
}
function withinRateLimit(req: NextRequest) {
  const key = req.headers.get("cf-connecting-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const minute = Math.floor(Date.now() / 60000);
  const current = rateLimit.get(key);
  if (!current || current.minute !== minute) {
    if (rateLimit.size > 2000) rateLimit.clear();
    rateLimit.set(key, { minute, count: 1 });
    return true;
  }
  if (current.count >= RATE_LIMIT_PER_MINUTE) return false;
  current.count++;
  return true;
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  if (Number(req.headers.get("content-length") || 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
  }
  if (!withinRateLimit(req)) return NextResponse.json({ error: "rate_limited" }, { status: 429 });

  let body: unknown;
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!isRecord(body) || !isRecord(body.capabilities)) {
    return NextResponse.json({ error: "invalid_event" }, { status: 400 });
  }
  const eventType = body.event_type;
  const expectedStatus = eventType === "processing_started" ? "processing"
    : eventType === "processing_completed" ? "completed" : "failed";
  if (!isUuid(body.event_id) || !isUuid(body.request_id) || !isUuid(body.anonymous_id) ||
      typeof body.operation !== "string" || !operations.has(body.operation) ||
      typeof eventType !== "string" || !eventTypes.has(eventType) || body.status !== expectedStatus ||
      !optionalInteger(body.input_width, 1, 16000) || !optionalInteger(body.input_height, 1, 16000) ||
      !optionalInteger(body.output_width, 1, 32000) || !optionalInteger(body.output_height, 1, 32000) ||
      !optionalInteger(body.source_bytes, 1, 100000000) || !optionalInteger(body.output_bytes, 1, 100000000) ||
      !integer(body.duration_ms, 0, 600000) || !optionalInteger(body.attempt, 1, 3) ||
      !optionalInteger(body.scale, 2, 16) || (body.scale !== undefined && ![2, 4, 8, 16].includes(Number(body.scale))) ||
      !optionalText(body.model_tier, 32) || !optionalText(body.error_code, 64) ||
      (body.runtime_warm !== undefined && typeof body.runtime_warm !== "boolean") ||
      !optionalText(body.error_phase, 32) || !optionalText(body.error_message, 1000) ||
      !optionalText(body.page_path, 255) || !optionalText(body.locale, 16) ||
      (body.output_format !== undefined && !["jpg", "png", "webp"].includes(String(body.output_format))) ||
      (eventType === "processing_completed" && (!integer(body.output_width, 1, 32000) || !integer(body.output_height, 1, 32000) || !integer(body.output_bytes, 1, 100000000)))
  ) return NextResponse.json({ error: "invalid_event" }, { status: 400 });

  const caps = body.capabilities;
  const capabilities = {
    worker: caps.worker === true, wasm: caps.wasm === true,
    offscreen_canvas: caps.offscreen_canvas === true,
    image_bitmap: caps.image_bitmap === true,
    indexed_db: caps.indexed_db === true,
    mobile_viewport: caps.mobile_viewport === true,
    device_memory_gb: integer(caps.device_memory_gb, 0, 64) ? caps.device_memory_gb : null,
    hardware_concurrency: integer(caps.hardware_concurrency, 0, 256) ? caps.hardware_concurrency : null,
  };
  try {
    const userUuid = await getUserUuid().catch(() => "");
    const { error } = await getSupabaseClient().from(getTableName("browser_tool_events")).insert({
      event_id: body.event_id,
      request_id: body.request_id,
      anonymous_id: body.anonymous_id,
      user_uuid: userUuid || null,
      operation: body.operation,
      event_type: eventType,
      status: body.status,
      error_code: body.error_code || null,
      error_phase: body.error_phase || null,
      error_message: sanitizeMessage(body.error_message),
      attempt: body.attempt || null,
      model_tier: body.model_tier || null,
      runtime_warm: body.runtime_warm ?? null,
      scale: body.scale || null,
      output_format: body.output_format || null,
      input_width: body.input_width || null,
      input_height: body.input_height || null,
      output_width: body.output_width || null,
      output_height: body.output_height || null,
      source_bytes: body.source_bytes || null,
      output_bytes: body.output_bytes || null,
      duration_ms: body.duration_ms,
      capabilities,
      page_path: body.page_path || null,
      locale: body.locale || null,
      cf_country: (req.headers.get("cf-ipcountry") || "").slice(0, 8) || null,
      user_agent: (req.headers.get("user-agent") || "").slice(0, 300) || null,
    });
    if (error && error.code !== "23505") throw error;
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error("[BrowserImageTools] Could not save event", error);
    return NextResponse.json({ error: "event_not_saved" }, { status: 503 });
  }
}
