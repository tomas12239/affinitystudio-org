const WEBHOOK_MAX_SKEW_SECONDS = 300;

export interface WhopWebhookEvent {
  id: string;
  type: string;
  api_version?: string;
  timestamp?: string;
  data: Record<string, any>;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Verify Whop Standard Webhooks HMAC-SHA256 signature.
 * Uses the literal UTF-8 bytes of the `ws_...` secret (including the `ws_` prefix).
 */
export async function verifyWhopWebhookSignature(
  rawBody: string,
  headers: {
    webhookId: string | null;
    webhookTimestamp: string | null;
    webhookSignature: string | null;
  },
  secretOverride?: string,
  nowMs: number = Date.now(),
): Promise<WhopWebhookEvent> {
  const secret = (secretOverride ?? process.env.WHOP_WEBHOOK_SECRET ?? "").trim();
  if (!secret) throw new Error("WHOP_WEBHOOK_SECRET is not configured");

  const { webhookId, webhookTimestamp, webhookSignature } = headers;
  if (!webhookId || !webhookTimestamp || !webhookSignature) {
    throw new Error(
      "Missing Standard Webhooks headers (webhook-id/timestamp/signature)",
    );
  }

  const tsSeconds = Number(webhookTimestamp);
  if (!Number.isFinite(tsSeconds)) {
    throw new Error("Invalid webhook-timestamp header");
  }
  const nowSeconds = Math.floor(nowMs / 1000);
  if (Math.abs(nowSeconds - tsSeconds) > WEBHOOK_MAX_SKEW_SECONDS) {
    throw new Error("Webhook timestamp outside 300s tolerance window");
  }

  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sigBytes = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(signedContent)),
  );
  const expectedBase64 = bytesToBase64(sigBytes);

  const signatures = webhookSignature
    .trim()
    .split(/\s+/)
    .map((entry) => entry.trim())
    .filter(Boolean);

  const matched = signatures.some((entry) => {
    const comma = entry.indexOf(",");
    if (comma < 0) return false;
    const version = entry.slice(0, comma);
    const sig = entry.slice(comma + 1);
    return version === "v1" && timingSafeEqual(sig, expectedBase64);
  });

  if (!matched) {
    throw new Error("Invalid Whop webhook signature");
  }

  const parsed = JSON.parse(rawBody) as WhopWebhookEvent;
  if (!parsed || typeof parsed !== "object" || !parsed.type) {
    throw new Error("Malformed Whop webhook payload");
  }
  if (!parsed.id) parsed.id = webhookId;
  return parsed;
}

export function evaluateWhopProjectScope(
  metadata: Record<string, any>,
  expectedProjectSlug: string = "affinitystudio-org",
  expectedSiteSubstring: string = "affinitystudio.org",
): { allowed: true } | { allowed: false; reason: string } {
  if (
    metadata.project &&
    String(metadata.project).trim().toLowerCase() !==
      expectedProjectSlug.trim().toLowerCase()
  ) {
    return { allowed: false, reason: `other_project:${metadata.project}` };
  }
  if (
    metadata.site &&
    !String(metadata.site)
      .trim()
      .toLowerCase()
      .includes(expectedSiteSubstring.trim().toLowerCase())
  ) {
    return { allowed: false, reason: `other_site:${metadata.site}` };
  }
  return { allowed: true };
}
