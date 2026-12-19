export const runtime = "nodejs";

import { getSupabaseAdminClient } from "@/models/db-admin";
import { getTableName } from "@/models/db";
import { getUserUuid } from "@/services/user";

const MAX_BODY_LENGTH = 20_000;
const MAX_METADATA_LENGTH = 2_000;

const PROVIDERS = new Set(["stripe", "paypal", "whop"]);
const ENTRY_POINTS = new Set([
  "stripe_card",
  "paypal_wallet",
  "paypal_card",
  "paypal_credit",
  "paypal_sdk",
  "paypal_entry",
  "whop_button",
]);
const STAGES = new Set([
  "stripe_checkout_api_failed",
  "stripe_checkout_response_invalid",
  "stripe_js_load_failed",
  "stripe_redirect_failed",
  "stripe_client_unexpected_error",
  "paypal_checkout_api_failed",
  "paypal_checkout_response_invalid",
  "paypal_reference_missing",
  "paypal_popup_blocked",
  "paypal_sdk_action_failed",
  "paypal_card_fields_failed",
  "paypal_capture_client_failed",
  "paypal_client_unexpected_error",
  "whop_checkout_failed",
]);
const METADATA_KEYS = new Set([
  "online",
  "viewport",
  "connection_type",
  "mode",
  "price_tier",
  "response_content_type",
]);

function stripUrlQuery(value: string) {
  return value.replace(/https?:\/\/[^\s)]+/gi, (candidate) => {
    try {
      const url = new URL(candidate);
      return `${url.origin}${url.pathname}`;
    } catch {
      return candidate.split(/[?#]/, 1)[0];
    }
  });
}

function redactSecrets(value: string) {
  return stripUrlQuery(value)
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]+\b/g, "[redacted-key]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[redacted-token]")
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, "[redacted-number]")
    .replace(/([?&](?:token|key|secret|client_secret|session_id)=)[^&\s]+/gi, "$1[redacted]");
}

function safeText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return undefined;
  const cleaned = redactSecrets(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  return cleaned ? cleaned.slice(0, maxLength) : undefined;
}

function safeIdentifier(value: unknown, maxLength: number) {
  if (typeof value !== "string") return undefined;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLength);
  if (!cleaned || !/^[A-Za-z0-9._:/-]+$/.test(cleaned)) return undefined;
  return cleaned;
}

function safePagePath(value: unknown) {
  const text = safeText(value, 500);
  if (!text) return undefined;
  try {
    const url = new URL(text, "https://payment-diagnostics.invalid");
    return url.pathname.slice(0, 500);
  } catch {
    return undefined;
  }
}

function safeApiPath(value: unknown) {
  const path = safePagePath(value);
  return path?.startsWith("/api/") ? path.slice(0, 255) : undefined;
}

function safeHttpStatus(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599
    ? value
    : undefined;
}

function safeOccurredAt(value: unknown) {
  if (typeof value !== "string") return new Date().toISOString();
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : new Date().toISOString();
}

function safeMetadata(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  const output: Record<string, string | number | boolean> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (!METADATA_KEYS.has(key)) continue;
    if (typeof item === "boolean" || typeof item === "number") {
      output[key] = item;
    } else if (typeof item === "string") {
      const cleaned = safeText(item, 200);
      if (cleaned) output[key] = cleaned;
    }
  }

  const serialized = JSON.stringify(output);
  return serialized.length <= MAX_METADATA_LENGTH ? output : {};
}

function jsonResponse(code: number, message: string, status: number) {
  return Response.json(
    { code, message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  try {
    const userUuid = await getUserUuid();
    if (!userUuid) {
      return jsonResponse(-1, "unauthorized", 401);
    }

    const rawBody = await req.text();
    if (!rawBody || rawBody.length > MAX_BODY_LENGTH) {
      return jsonResponse(-1, "invalid payload", 400);
    }

    let input: Record<string, unknown>;
    try {
      const parsed = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return jsonResponse(-1, "invalid payload", 400);
      }
      input = parsed as Record<string, unknown>;
    } catch {
      return jsonResponse(-1, "invalid payload", 400);
    }

    const provider = safeText(input.provider, 20);
    const stage = safeText(input.stage, 80);
    const entryPoint = safeText(input.entry_point, 40);
    const clientErrorId = safeIdentifier(input.client_error_id, 80);

    if (
      !provider ||
      !PROVIDERS.has(provider) ||
      !stage ||
      !STAGES.has(stage) ||
      !clientErrorId ||
      (entryPoint && !ENTRY_POINTS.has(entryPoint))
    ) {
      return jsonResponse(-1, "invalid payload", 400);
    }

    const releaseSha =
      safeIdentifier(process.env.CF_PAGES_COMMIT_SHA, 80) ||
      safeIdentifier(process.env.VERCEL_GIT_COMMIT_SHA, 80) ||
      safeIdentifier(input.release_sha, 80);

    const row = {
      client_error_id: clientErrorId,
      checkout_attempt_id: safeIdentifier(input.checkout_attempt_id, 80),
      user_uuid: userUuid,
      order_no: safeIdentifier(input.order_no, 255),
      occurred_at: safeOccurredAt(input.occurred_at),
      provider,
      entry_point: entryPoint,
      stage,
      error_type: safeText(input.error_type, 120),
      error_code: safeText(input.error_code, 120),
      error_message: safeText(input.error_message, 500) || "Unknown payment error",
      error_stack: safeText(input.error_stack, 2_000),
      http_status: safeHttpStatus(input.http_status),
      api_path: safeApiPath(input.api_path),
      request_id: safeIdentifier(input.request_id, 160),
      response_code: safeText(input.response_code, 160),
      product_id: safeIdentifier(input.product_id, 255),
      page_path: safePagePath(input.page_path),
      locale: safeIdentifier(input.locale, 30),
      device_type: safeText(input.device_type, 40),
      operating_system: safeText(input.operating_system, 120),
      browser: safeText(input.browser, 120),
      device_model: safeText(input.device_model, 120),
      screen_resolution: safeIdentifier(input.screen_resolution, 40),
      user_agent: safeText(req.headers.get("user-agent"), 500),
      release_sha: releaseSha,
      metadata: safeMetadata(input.metadata),
    };

    const { error } = await getSupabaseAdminClient()
      .from(getTableName("payment_error_diagnostics"))
      .upsert(row, { onConflict: "client_error_id", ignoreDuplicates: true });

    if (error) {
      console.error("[PAYMENT_DIAGNOSTICS_WRITE_FAILED]", {
        code: error.code,
        message: error.message,
        stage,
        provider,
      });
      return jsonResponse(-1, "diagnostic write failed", 503);
    }

    return jsonResponse(0, "accepted", 202);
  } catch (error) {
    console.error("[PAYMENT_DIAGNOSTICS_ROUTE_FAILED]", error);
    return jsonResponse(-1, "diagnostic write failed", 500);
  }
}
