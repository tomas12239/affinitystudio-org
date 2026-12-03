import "server-only";

import DodoPayments from "dodopayments";

import { getPaymentProduct, type PaymentProduct } from "@/lib/payment/catalog";

export type DodoEnvironment = "test_mode" | "live_mode";

export type ResolvedDodoProduct = PaymentProduct & {
  dodoProductId: string;
};

let cachedClient: DodoPayments | undefined;

export function getDodoEnvironment(): DodoEnvironment {
  const value = process.env.DODO_PAYMENTS_ENVIRONMENT || "test_mode";
  if (value !== "test_mode" && value !== "live_mode") {
    throw new Error("DODO_PAYMENTS_ENVIRONMENT must be test_mode or live_mode");
  }
  return value;
}

export function getDodoClient() {
  const bearerToken = process.env.DODO_PAYMENTS_API_KEY?.trim();
  if (!bearerToken) throw new Error("Dodo Payments is not configured");

  if (!cachedClient) {
    cachedClient = new DodoPayments({
      bearerToken,
      webhookKey: process.env.DODO_PAYMENTS_WEBHOOK_KEY,
      environment: getDodoEnvironment(),
      timeout: 20_000,
      maxRetries: 2,
    });
  }
  return cachedClient;
}

function getConfiguredProductIds(): Record<string, string> {
  const raw = process.env.DODO_PAYMENTS_PRODUCT_IDS;
  if (!raw) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("DODO_PAYMENTS_PRODUCT_IDS must be valid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("DODO_PAYMENTS_PRODUCT_IDS must be a JSON object");
  }

  return Object.fromEntries(
    Object.entries(parsed).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" && entry[1].startsWith("pdt_"),
    ),
  );
}

export function resolveDodoProduct(productId: unknown): ResolvedDodoProduct {
  if (typeof productId !== "string") throw new Error("Invalid product");
  const product = getPaymentProduct(productId);
  if (!product) throw new Error("Invalid product");
  const dodoProductId = getConfiguredProductIds()[product.product_id];
  if (!dodoProductId) {
    throw new Error(`Dodo product is not configured: ${product.product_id}`);
  }
  return { ...product, dodoProductId };
}

export function getDodoProjectSlug() {
  return process.env.PAYMENT_PROJECT_SLUG || "phototea";
}

export function assertDodoBusiness(businessId: string) {
  const expected = process.env.DODO_PAYMENTS_BUSINESS_ID?.trim();
  if (!expected || businessId !== expected) {
    throw new Error("Dodo resource belongs to a different business");
  }
}

export async function validateDodoProductConfiguration(
  product: ResolvedDodoProduct,
) {
  const remote = await getDodoClient().products.retrieve(product.dodoProductId);
  assertDodoBusiness(remote.business_id);

  const expectedRecurring = product.interval !== "one-time";
  if (remote.is_recurring !== expectedRecurring) {
    throw new Error(`Dodo product billing type mismatch: ${product.product_id}`);
  }
  if (
    remote.metadata?.project !== getDodoProjectSlug() ||
    remote.metadata?.product_key !== product.product_id ||
    remote.metadata?.credits !== String(product.credits)
  ) {
    throw new Error(`Dodo product metadata mismatch: ${product.product_id}`);
  }
  if (remote.tax_category !== "saas" || remote.price.discount !== 0) {
    throw new Error(`Dodo product tax or discount mismatch: ${product.product_id}`);
  }
  if (
    remote.price.type === "usage_based_price" ||
    remote.price.currency !== "USD" ||
    remote.price.price !== product.amount
  ) {
    throw new Error(`Dodo product price mismatch: ${product.product_id}`);
  }

  if (expectedRecurring) {
    if (remote.price.type !== "recurring_price") {
      throw new Error(`Dodo recurring price is required: ${product.product_id}`);
    }
    const expectedInterval = product.interval === "year" ? "Year" : "Month";
    if (
      remote.price.payment_frequency_interval !== expectedInterval ||
      remote.price.payment_frequency_count !== 1
    ) {
      throw new Error(`Dodo recurring interval mismatch: ${product.product_id}`);
    }
  } else if (remote.price.type !== "one_time_price") {
    throw new Error(`Dodo one-time price is required: ${product.product_id}`);
  }
}
