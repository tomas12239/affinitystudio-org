import "server-only";

import catalog from "@/data/whop-product-catalog.json";
import { getPaymentProduct } from "@/lib/payment/catalog";
import {
  evaluateWhopProjectScope,
  verifyWhopWebhookSignature,
  type WhopWebhookEvent,
} from "@/lib/payment/whop-signature";

export {
  evaluateWhopProjectScope,
  verifyWhopWebhookSignature,
  type WhopWebhookEvent,
};

const WHOP_API_BASE = "https://api.whop.com/api/v1";
const WHOP_API_VERSION_DATE = "2026-12-09-1";

export type WhopCatalogProduct = (typeof catalog.products)[number];

export function getWhopAccountId(): string {
  return (process.env.WHOP_COMPANY_ID || catalog.accountId || "").trim();
}

export function isWhopConfigured(): boolean {
  return Boolean(process.env.WHOP_API_KEY?.trim() && getWhopAccountId());
}

export function getWhopProduct(
  businessProductId: string,
): WhopCatalogProduct | undefined {
  const definition = catalog.products.find(
    (product) => product.businessProductId === businessProductId,
  );
  const local = getPaymentProduct(businessProductId);
  if (!definition || !definition.whopPlanId || !local) return undefined;
  if (
    definition.amount !== local.amount ||
    definition.currency !== local.currency.toLowerCase() ||
    definition.credits !== local.credits ||
    definition.validMonths !== local.valid_months
  ) {
    throw new Error(`Whop catalog mismatch: ${businessProductId}`);
  }
  return definition;
}

export function findWhopProductByPlanId(
  planId?: string | null,
): WhopCatalogProduct | undefined {
  if (!planId) return undefined;
  return catalog.products.find((p) => p.whopPlanId === planId);
}

export function findWhopProductByWhopProductId(
  productId?: string | null,
): WhopCatalogProduct | undefined {
  if (!productId) return undefined;
  return catalog.products.find((p) => p.whopProductId === productId);
}

export class WhopCheckoutError extends Error {
  constructor(
    public stage: string,
    public code: string,
    message?: string,
  ) {
    super(message || `Whop checkout unavailable (${stage}); please retry.`);
  }
}

export async function createWhopCheckout(params: {
  planId: string;
  redirectUrl: string;
  metadata: Record<string, string>;
}): Promise<{ sessionId: string; checkoutUrl: string }> {
  const apiKey = process.env.WHOP_API_KEY?.trim();
  const accountId = getWhopAccountId();
  if (!apiKey || !accountId) {
    throw new WhopCheckoutError("config", "WHOP_NOT_CONFIGURED");
  }

  const response = await fetch(`${WHOP_API_BASE}/checkout_configurations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "Api-Version-Date":
        process.env.WHOP_API_VERSION_DATE || WHOP_API_VERSION_DATE,
    },
    body: JSON.stringify({
      account_id: accountId,
      variant_id: params.planId,
      redirect_url: params.redirectUrl,
      metadata: params.metadata,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const payload = (await response.json().catch(() => null)) as
    | { id?: string; purchase_url?: string; error?: { message?: string } }
    | null;

  if (!response.ok || !payload?.id || !payload?.purchase_url) {
    throw new WhopCheckoutError(
      "provider_session",
      `HTTP_${response.status}`,
      payload?.error?.message ||
        `Whop checkout_configurations failed (${response.status})`,
    );
  }

  return {
    sessionId: payload.id,
    checkoutUrl: payload.purchase_url,
  };
}

export async function fetchWhopPayment(
  paymentId: string,
): Promise<Record<string, any> | null> {
  const apiKey = process.env.WHOP_API_KEY?.trim();
  if (!apiKey || !paymentId) return null;

  const response = await fetch(
    `${WHOP_API_BASE}/payments/${encodeURIComponent(paymentId)}`,
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        "Api-Version-Date":
          process.env.WHOP_API_VERSION_DATE || WHOP_API_VERSION_DATE,
      },
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) return null;
  return (await response.json().catch(() => null)) as Record<string, any> | null;
}
