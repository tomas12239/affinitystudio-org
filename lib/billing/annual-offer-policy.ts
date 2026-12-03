import type { Order } from "@/types/order";
// These markers are written only by an administrator, never by a request payload.
export function isAnnualPreviewOrder(order: Order, now = Date.now()) {
  let detail: Record<string, unknown>;
  try {
    detail = JSON.parse(order.order_detail || "{}");
  } catch {
    return false;
  }
  return Boolean(
    detail &&
    detail.is_test === true &&
    detail.manual_grant === true &&
    detail.no_stripe_subscription === true &&
    order.sub_id?.startsWith("manual_test_") &&
    order.status === "paid" &&
    order.product_id === "starter_monthly" &&
    order.interval === "month" &&
    order.amount === 2990 &&
    order.credits === 1100 &&
    Date.parse(order.expired_at) > now,
  );
}
export type AnnualOfferQuote = {
  mode?: "period_end" | "immediate" | "purchase";
  paymentUrl?: string | null;
  id: string;
  state: string;
  effectiveAt: string;
  expiresAt: string;
  dueToday: number;
  annualAmount: number;
  monthlyAmount: number;
  currency: string;
  annualCredits: number;
  savings: number;
};
export type AnnualOffer = {
  action?: "upgrade_existing" | "create_checkout";
  mode: "preview" | "live";
  subscriptionId: string;
  quote: AnnualOfferQuote;
};
