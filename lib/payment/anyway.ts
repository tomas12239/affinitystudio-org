import {
  createPublicKey,
  verify as verifySignature,
  type JsonWebKey,
} from "node:crypto";

const DEFAULT_MERCHANT_API_BASE = "https://merchant-api-prod.anyway.sh";
const DEFAULT_SIGNING_KEY_URL = "https://api.anyway.sh/v1/webhooks/signing-key";
const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;
const ALLOWED_CHECKOUT_HOSTS = new Set([
  "app.anyway.sh",
  "checkout.anyway.sh",
  "pay.anyway.sh",
]);

type AnywayProductEntry = {
  productId: string;
  paymentLinkUrl?: string;
};

type AnywaySigningKeyResponse = {
  keys?: JsonWebKey[];
};

type AnywayCheckoutSessionResponse = {
  id?: string;
  url?: string;
  status?: string;
  merchantReference?: string;
};

export type AnywayCheckoutSessionDetail = {
  id?: string;
  url?: string | null;
  status?: string;
  orderId?: string | null;
  orderStatus?: string;
  merchantReference?: string | null;
  amount?: number;
  currency?: string;
  productName?: string;
  product?: { id?: string; productId?: string; name?: string };
  metadata?: Record<string, string> | null;
};

export type AnywayVerifiedOrder = {
  orderId?: string;
  id?: string;
  orgId?: string;
  status?: string;
  amountCents?: number;
  amount?: number;
  currency?: string;
  customerEmail?: string;
  merchantReference?: string;
  checkoutSessionId?: string;
  productId?: string;
  product?: { id?: string; productId?: string; name?: string };
  paymentLinkId?: string;
  subscriptionId?: string;
  providerSubscriptionId?: string;
  createdAt?: string;
  updatedAt?: string;
};

let cachedVerificationKeys:
  | { expiresAt: number; keys: ReturnType<typeof createPublicKey>[] }
  | undefined;

export function getAnywayApiKey(): string {
  return (
    process.env.ANYWAY_API_KEY?.trim() ||
    process.env.ANYWAY_MERCHANT_API_KEY?.trim() ||
    ""
  );
}

function getAnywayMerchantApiBase(): string {
  const raw = (
    process.env.ANYWAY_MERCHANT_API_BASE_URL ||
    process.env.ANYWAY_MERCHANT_API_BASE ||
    DEFAULT_MERCHANT_API_BASE
  )
    .trim()
    .replace(/\/$/, "");
  const parsed = new URL(raw);
  if (parsed.protocol !== "https:") {
    throw new Error("Anyway Merchant API base URL must use HTTPS");
  }
  return parsed.toString().replace(/\/$/, "");
}

function parseProductCatalog(): Record<string, AnywayProductEntry> {
  const raw = (
    process.env.ANYWAY_PRODUCT_MAP ||
    process.env.ANYWAY_PRODUCT_LINKS ||
    process.env.ANYWAY_PRICE_LINKS_JSON ||
    ""
  ).trim();
  if (!raw) throw new Error("Anyway product catalog is not configured");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Anyway product catalog must be valid JSON");
  }

  const catalog: Record<string, AnywayProductEntry> = {};

  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      const key =
        typeof record.priceId === "string"
          ? record.priceId.trim()
          : typeof record.product_id === "string"
            ? record.product_id.trim()
            : "";
      const productId =
        typeof record.productId === "string" ? record.productId.trim() : "";
      const paymentLinkUrl =
        typeof record.paymentLinkUrl === "string"
          ? record.paymentLinkUrl.trim()
          : undefined;
      if (key && productId) {
        catalog[key] = { productId, paymentLinkUrl };
      }
    }
    return catalog;
  }

  if (parsed && typeof parsed === "object") {
    for (const [key, value] of Object.entries(
      parsed as Record<string, unknown>,
    )) {
      if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed.startsWith("PRD")) {
          catalog[key] = { productId: trimmed };
        }
      } else if (value && typeof value === "object") {
        const record = value as Record<string, unknown>;
        const productId =
          typeof record.productId === "string" ? record.productId.trim() : "";
        const paymentLinkUrl =
          typeof record.paymentLinkUrl === "string"
            ? record.paymentLinkUrl.trim()
            : undefined;
        if (productId) {
          catalog[key] = { productId, paymentLinkUrl };
        }
      }
    }
    return catalog;
  }

  throw new Error("Anyway product catalog must be a JSON object or array");
}

export function isAnywayCheckoutReady(): boolean {
  if (process.env.ANYWAY_CHECKOUT_ENABLED !== "true") return false;
  if (!getAnywayApiKey()) return false;
  try {
    const catalog = parseProductCatalog();
    return Object.keys(catalog).length > 0;
  } catch {
    return false;
  }
}

export function getAnywayProductConfig(localProductId: string) {
  const entry = parseProductCatalog()[localProductId];
  if (!entry?.productId) {
    throw new Error(`Anyway product is not configured: ${localProductId}`);
  }
  return {
    productId: entry.productId,
    paymentLinkUrl: entry.paymentLinkUrl || "",
  };
}

export function validateAnywayCheckoutUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  if (
    parsed.protocol !== "https:" ||
    !ALLOWED_CHECKOUT_HOSTS.has(parsed.hostname)
  ) {
    throw new Error("Anyway checkout URL failed host allowlist verification");
  }
  return parsed.toString();
}

export async function createAnywayCheckoutSession(input: {
  localProductId: string;
  orderNo: string;
  userUuid: string;
  customerEmail?: string;
  amount: number;
  currency: string;
  interval: "month" | "year" | "one-time";
  successUrl: string;
  cancelUrl: string;
  checkoutAttemptId?: string;
}) {
  const apiKey = getAnywayApiKey();
  if (!apiKey) {
    throw new Error("Anyway Merchant API key is not configured");
  }
  const product = getAnywayProductConfig(input.localProductId);
  const base = getAnywayMerchantApiBase();

  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new Error("Anyway checkout amount must be a positive integer");
  }

  const pricingData: Record<string, unknown> = {
    productId: product.productId,
    amount: input.amount,
    currency: input.currency.toUpperCase(),
    pricingType: input.interval === "one-time" ? "ONE_TIME" : "SUBSCRIPTION",
  };
  if (input.interval !== "one-time") {
    pricingData.billingInterval = input.interval === "year" ? "YEAR" : "MONTH";
    pricingData.billingIntervalCount = 1;
  }

  const metadata: Record<string, string> = {
    user_id: input.userUuid,
    product_id: input.localProductId,
    source: "affinitystudio_org_web",
  };
  if (input.checkoutAttemptId) {
    metadata.checkout_attempt_id = input.checkoutAttemptId;
  }

  const payload: Record<string, unknown> = {
    merchantReference: input.orderNo,
    pricingData,
    quantity: 1,
    successUrl: input.successUrl,
    cancelUrl: input.cancelUrl,
    metadata,
  };
  if (input.customerEmail && input.customerEmail.length <= 255) {
    payload.customerEmail = input.customerEmail;
  }

  const response = await fetch(`${base}/v1/checkout-sessions`, {
    method: "POST",
    headers: {
      "X-API-Key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
      "Idempotency-Key": input.orderNo,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });

  const envelope = (await response.json().catch(() => undefined)) as
    | {
        success?: boolean;
        data?: AnywayCheckoutSessionResponse;
        message?: string;
        code?: string;
      }
    | undefined;

  if (!response.ok || !envelope?.data?.url || !envelope?.data?.id) {
    const code = envelope?.code || `HTTP_${response.status}`;
    throw new Error(`Anyway checkout session failed (${response.status}: ${code})`);
  }

  const checkoutUrl = validateAnywayCheckoutUrl(envelope.data.url);
  return {
    product,
    sessionId: envelope.data.id,
    checkoutUrl,
  };
}

export async function anywayMerchantApiRequest<T>(path: string): Promise<T> {
  if (!path.startsWith("/v1/") || path.startsWith("//") || path.includes("..")) {
    throw new Error("Anyway Merchant API path is invalid");
  }
  const apiKey = getAnywayApiKey();
  if (!apiKey) throw new Error("Anyway Merchant API key is not configured");
  const base = getAnywayMerchantApiBase();
  const response = await fetch(`${base}${path}`, {
    headers: { "X-API-Key": apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  const envelope = (await response.json().catch(() => undefined)) as
    | { success?: boolean; data?: T; message?: string }
    | undefined;
  if (!response.ok || !envelope?.success || envelope.data === undefined) {
    throw new Error(`Anyway Merchant API request failed (${response.status})`);
  }
  return envelope.data;
}

export async function fetchAnywayCheckoutSession(
  sessionId: string,
): Promise<AnywayCheckoutSessionDetail> {
  return anywayMerchantApiRequest<AnywayCheckoutSessionDetail>(
    `/v1/checkout-sessions/${encodeURIComponent(sessionId)}`,
  );
}

export async function fetchAnywayOrder(orderId: string): Promise<AnywayVerifiedOrder> {
  return anywayMerchantApiRequest<AnywayVerifiedOrder>(
    `/v1/orders/${encodeURIComponent(orderId)}`,
  );
}

function configuredJwks() {
  const raw = process.env.ANYWAY_WEBHOOK_JWKS?.trim();
  if (!raw) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("ANYWAY_WEBHOOK_JWKS must be valid JSON");
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !Array.isArray((parsed as AnywaySigningKeyResponse).keys)
  ) {
    throw new Error("ANYWAY_WEBHOOK_JWKS must contain a keys array");
  }
  return parsed as AnywaySigningKeyResponse;
}

async function getVerificationKeys(forceRefresh = false) {
  if (
    !forceRefresh &&
    cachedVerificationKeys &&
    cachedVerificationKeys.expiresAt > Date.now()
  ) {
    return cachedVerificationKeys.keys;
  }
  let document = configuredJwks();
  if (!document) {
    const response = await fetch(
      process.env.ANYWAY_WEBHOOK_SIGNING_KEY_URL || DEFAULT_SIGNING_KEY_URL,
      { signal: AbortSignal.timeout(5_000), cache: "no-store" },
    );
    if (!response.ok) throw new Error("Unable to load Anyway webhook signing keys");
    document = (await response.json()) as AnywaySigningKeyResponse;
  }
  const keys = (document.keys || [])
    .filter((key) => key.kty === "OKP" && key.crv === "Ed25519" && key.x)
    .map((key) => createPublicKey({ key, format: "jwk" }));
  if (!keys.length) throw new Error("Anyway webhook signing keys are empty");
  cachedVerificationKeys = { expiresAt: Date.now() + 60 * 60 * 1000, keys };
  return keys;
}

function verifyAgainstKeys(
  content: Buffer,
  signatureHeader: string,
  keys: ReturnType<typeof createPublicKey>[],
) {
  return signatureHeader.split(/\s+/).some((candidate) => {
    const [version, encoded] = candidate.split(",", 2);
    if (version !== "v1a" || !encoded) return false;
    try {
      const signature = Buffer.from(encoded, "base64");
      return keys.some((key) => verifySignature(null, content, key, signature));
    } catch {
      return false;
    }
  });
}

export async function verifyAnywayWebhook(input: {
  rawBody: string;
  webhookId: string | null;
  timestamp: string | null;
  signature: string | null;
}) {
  if (!input.webhookId || !input.timestamp || !input.signature || !input.rawBody) {
    throw new Error("Missing Anyway webhook data");
  }
  if (!/^\d+$/.test(input.timestamp)) throw new Error("Invalid Anyway webhook timestamp");
  const timestampSeconds = Number(input.timestamp);
  if (
    !Number.isSafeInteger(timestampSeconds) ||
    Math.abs(Math.floor(Date.now() / 1000) - timestampSeconds) > WEBHOOK_TOLERANCE_SECONDS
  ) {
    throw new Error("Stale Anyway webhook timestamp");
  }
  const content = Buffer.from(
    `${input.webhookId}.${input.timestamp}.${input.rawBody}`,
    "utf8",
  );
  const keys = await getVerificationKeys(false);
  if (verifyAgainstKeys(content, input.signature, keys)) {
    return;
  }
  // Force-refresh signing keys once in case Anyway rotated keys.
  const refreshedKeys = await getVerificationKeys(true);
  if (!verifyAgainstKeys(content, input.signature, refreshedKeys)) {
    throw new Error("Invalid Anyway webhook signature");
  }
}

export function assertAnywayOrganization(orgId: unknown) {
  const expected = process.env.ANYWAY_ORG_ID?.trim();
  if (expected && orgId !== expected) {
    throw new Error("Anyway organization mismatch");
  }
}

export function normalizeAnywaySubscriptionEventTime(
  currentEventAt: string | undefined,
  incomingEventAt: string | undefined,
) {
  if (!incomingEventAt || !Number.isFinite(Date.parse(incomingEventAt))) {
    throw new Error("Anyway subscription event timestamp is invalid");
  }
  const normalized = new Date(incomingEventAt).toISOString();
  if (
    currentEventAt &&
    Number.isFinite(Date.parse(currentEventAt)) &&
    Date.parse(currentEventAt) >= Date.parse(normalized)
  ) {
    return undefined;
  }
  return normalized;
}
