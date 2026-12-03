import "server-only";

import catalog from "@/data/waffo-product-catalog.json";
import { getPaymentProduct } from "@/lib/payment/catalog";

const WAFFO_API_URL = "https://api.waffo.ai";

export type WaffoMode = "test" | "prod";
export type WaffoEvent = {
  id: string;
  eventId: string;
  eventType: string;
  storeId: string;
  mode: WaffoMode;
  timestamp: string;
  data: {
    orderMerchantExternalId?: string;
    orderMetadata?: Record<string, string>;
    orderId?: string;
    merchantProvidedBuyerIdentity?: string;
    paymentId?: string;
    productId?: string;
    amount?: string | number;
    chargedAmount?: string;
    refundedAmount?: string;
    listPrice?: { total?: string };
    periodNumber?: number;
    currency?: string;
    buyerEmail?: string;
    currentPeriodStart?: string;
    currentPeriodEnd?: string;
    paymentDate?: string;
    canceledAt?: string;
  };
};

export const WAFFO_WEBHOOK_EVENTS = [
  "order.completed",
  "subscription.activated",
  "subscription.payment_succeeded",
  "subscription.renewed",
  "subscription.recovered",
  "subscription.canceling",
  "subscription.uncanceled",
  "subscription.updated",
  "subscription.canceled",
  "subscription.past_due",
  "refund.succeeded",
  "refund.failed",
] as const;

const WEBHOOK_PUBLIC_KEYS: Record<WaffoMode, string> = {
  test: `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxnmRY6yMMA3lVqmAU6ZG
b1sjL/+r/z6E+ZjkXaDAKiqOhk9rpazni0bNsGXwmftTPk9jy2wn+j6JHODD/WH/
SCnSfvKkLIjy4Hk7BuCgB174C0ydan7J+KgXLkOwgCAxxB68t2tezldwo74ZpXgn
F49opzMvQ9prEwIAWOE+kV9iK6gx/AckSMtHIHpUesoPDkldpmFHlB2qpf1vsFTZ
5kD6DmGl+2GIVK01aChy2lk8pLv0yUMu18v44sLkO5M44TkGPJD9qG09wrvVG2wp
OTVCn1n5pP8P+HRLcgzbUB3OlZVfdFurn6EZwtyL4ZD9kdkQ4EZE/9inKcp3c1h4
xwIDAQAB
-----END PUBLIC KEY-----`,
  prod: `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAz+xApdTIb4ua+DgZKQ54
iBsD82ybyhGCLRETONW4Jgbb3A8DUM1LqBk6r/CmTOCHqLalTQHNigvP3R5zkDNX
iRJz6gA4MJ/+8K0+mnEE2RISQzN+Qu65TNd6svb+INm/kMaftY4uIXr6y6kchtTJ
dwnQhcKdAL2v7h7IFnkVelQsKxDdb2PqX8xX/qwd01iXvMcpCCaXovUwZsxH2QN5
ZKBTseJivbhUeyJCco4fdUyxOMHe2ybCVhyvim2uxAl1nkvL5L8RCWMCAV55LLo0
9OhmLahz/DYNu13YLVP6dvIT09ZFBYU6Owj1NxdinTynlJCFS9VYwBgmftosSE1U
dwIDAQAB
-----END PUBLIC KEY-----`,
};

export function getWaffoMode(): WaffoMode {
  return process.env.NODE_ENV === "production" ? "prod" : "test";
}

export function isWaffoConfigured() {
  return Boolean(process.env.WAFFO_MERCHANT_ID && process.env.WAFFO_PRIVATE_KEY);
}

export function getWaffoProduct(businessProductId: string) {
  const configured = catalog.products.find(
    (product) => product.businessProductId === businessProductId,
  );
  const canonical = getPaymentProduct(businessProductId);
  if (!configured || !configured.waffoProductId || !canonical) return undefined;
  if (
    configured.amount !== canonical.amount ||
    configured.currency !== canonical.currency.toLowerCase() ||
    configured.credits !== canonical.credits ||
    configured.validMonths !== canonical.valid_months
  ) {
    throw new Error(`Waffo catalog mismatch: ${businessProductId}`);
  }
  return configured;
}

function bytesToBase64(bytes: Uint8Array) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value);
}

function base64ToBytes(value: string) {
  const binary = atob(value.replace(/\s+/g, ""));
  return Uint8Array.from(binary, (letter) => letter.charCodeAt(0));
}

function pemBody(value: string) {
  return value
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN (?:RSA )?(?:PRIVATE|PUBLIC) KEY-----/g, "")
    .replace(/-----END (?:RSA )?(?:PRIVATE|PUBLIC) KEY-----/g, "")
    .replace(/\s+/g, "");
}

async function importKey(pem: string, kind: "private" | "public") {
  return crypto.subtle.importKey(
    kind === "private" ? "pkcs8" : "spki",
    base64ToBytes(pemBody(pem)),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    [kind === "private" ? "sign" : "verify"],
  );
}

async function signedPost<T>(
  path: string,
  payload: object,
  options: { noIdempotency?: boolean; idempotencyWindow?: number } = {},
) {
  const merchantId = process.env.WAFFO_MERCHANT_ID;
  const privateKey = process.env.WAFFO_PRIVATE_KEY;
  if (!merchantId || !privateKey) throw new Error("Waffo is not configured");
  const body = JSON.stringify(payload);
  const timestampSeconds = Math.floor(Date.now() / 1000);
  const timestamp = String(timestampSeconds);
  const bodyHash = bytesToBase64(new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body)),
  ));
  const canonical = `POST\n${path}\n${timestamp}\n${bodyHash}`;
  const signature = bytesToBase64(new Uint8Array(await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    await importKey(privateKey, "private"),
    new TextEncoder().encode(canonical),
  )));
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Merchant-Id": merchantId,
    "X-Timestamp": timestamp,
    "X-Signature": signature,
  };
  if (!options.noIdempotency) {
    const window = options.idempotencyWindow
      ? `:${Math.floor(timestampSeconds / options.idempotencyWindow)}`
      : "";
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${merchantId}:${path}:${body}${window}`),
    );
    headers["X-Idempotency-Key"] = Array.from(
      new Uint8Array(digest),
      (byte) => byte.toString(16).padStart(2, "0"),
    ).join("");
  }
  const response = await fetch(`${WAFFO_API_URL}${path}`, {
    method: "POST",
    headers,
    body,
  });
  const envelope = await response.json() as {
    data?: T;
    errors?: Array<{ message: string }>;
  };
  if (!response.ok || envelope.errors?.length || !envelope.data) {
    throw new Error(envelope.errors?.[0]?.message || `Waffo request failed (${response.status})`);
  }
  return envelope.data;
}

export async function createWaffoCheckout(params: {
  productId: string;
  currency: string;
  buyerIdentity: string;
  buyerEmail: string;
  successUrl: string;
  orderMerchantExternalId: string;
  metadata: Record<string, string>;
}) {
  const { buyerIdentity, ...sessionParams } = params;
  const [auth, session] = await Promise.all([
    signedPost<{ token: string; expiresAt: string }>(
      "/v1/actions/auth/issue-session-token",
      { productId: params.productId, buyerIdentity },
      { idempotencyWindow: 60 },
    ),
    signedPost<{ sessionId: string; checkoutUrl: string; expiresAt: string }>(
      "/v1/actions/checkout/create-session",
      sessionParams,
      { idempotencyWindow: 60 },
    ),
  ]);
  return { ...session, checkoutUrl: `${session.checkoutUrl}#token=${auth.token}` };
}

export async function cancelWaffoSubscription(orderId: string) {
  return signedPost<{ orderId: string; status: string }>(
    "/v1/actions/subscription-order/cancel-order",
    { orderId },
  );
}

export async function createWaffoRefundTicket(params: {
  paymentId: string;
  reason: string;
  amountMinor: number;
  currency: string;
  externalId: string;
  orderNo: string;
}) {
  return signedPost<{ ticket: { id: string; status: string } }>(
    "/v1/actions/refund-ticket/create-ticket",
    {
      paymentId: params.paymentId,
      reason: params.reason,
      requestedAmount: {
        amount: (params.amountMinor / 100).toFixed(2),
        currency: params.currency.toUpperCase(),
      },
      refundTicketMerchantExternalId: params.externalId,
      metadata: { orderNo: params.orderNo },
    },
  );
}

export async function verifyWaffoWebhook(payload: string, header: string | null) {
  if (!header) throw new Error("Missing X-Waffo-Signature header");
  const parts = Object.fromEntries(header.split(",").map((part) => {
    const separator = part.indexOf("=");
    return [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
  }));
  const timestamp = Number(parts.t);
  const ageMs = Date.now() - timestamp;
  if (!Number.isFinite(timestamp) || !parts.v1 || ageMs > 45 * 60 * 1000 || ageMs < -60 * 1000) {
    throw new Error("Invalid Waffo webhook signature header");
  }
  const key = await importKey(WEBHOOK_PUBLIC_KEYS[getWaffoMode()], "public");
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    base64ToBytes(parts.v1),
    new TextEncoder().encode(`${parts.t}.${payload}`),
  );
  if (!valid) throw new Error("Invalid Waffo webhook signature");
  const event = JSON.parse(payload) as WaffoEvent;
  if (event.mode !== getWaffoMode()) throw new Error("Unexpected Waffo environment");
  return event;
}
