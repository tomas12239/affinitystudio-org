import type { Order } from "@/types/order";

export type CheckoutAttemptProvider = "stripe" | "paypal" | "dodo" | "anyway" | "whop";

export function createCheckoutAttemptId(provider: CheckoutAttemptProvider) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${provider}_${crypto.randomUUID()}`;
  }
  return `${provider}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

export type CheckoutAttemptDetail = Record<string, unknown> & {
  checkout_attempt_id?: string;
  checkout_state?: "creating" | "ready";
};

export function normalizeCheckoutAttemptId(value: unknown) {
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  return /^[A-Za-z0-9_-]{8,80}$/.test(normalized)
    ? normalized
    : undefined;
}

export function createCheckoutAttemptDetail(
  checkoutAttemptId: string | undefined,
  detail: Record<string, unknown> = {},
): string | undefined {
  if (!checkoutAttemptId) return Object.keys(detail).length
    ? JSON.stringify(detail)
    : undefined;

  return JSON.stringify({
    ...detail,
    checkout_attempt_id: checkoutAttemptId,
  });
}

export function parseCheckoutAttemptDetail(order: Pick<Order, "order_detail">) {
  if (!order.order_detail) return {};
  try {
    const parsed = JSON.parse(order.order_detail);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as CheckoutAttemptDetail
      : {};
  } catch {
    return {};
  }
}
