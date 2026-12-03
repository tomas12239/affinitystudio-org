import { assertNoStripeSubscription } from "@/services/billing/annual-existing-actions";
export const runtime = "nodejs";
import { getUserUuid } from "@/services/user";
import { getOrdersByUserUuid } from "@/models/order";
import { getPaymentProduct } from "@/lib/payment/catalog";
import {
  annualEnabled,
  annualStorageReady,
  getAnnualState,
  previewAnnual,
} from "@/services/billing/annual-change";
import { isAnnualPreviewOrder } from "@/lib/billing/annual-offer-policy";

const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function POST(req: Request) {
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return json({ error: "INVALID_ORIGIN" }, 403);
  const user = await getUserUuid();
  if (!user) return json({ error: "UNAUTHORIZED" }, 401);
  try {
    const orders = await getOrdersByUserUuid(user);
    const order = orders?.find(
      (o) =>
        (o.interval === "month" || o.interval === "year") &&
        !["cancelled", "expired"].includes(o.subscription_status || ""),
    );
    if (!order) {
      if (
        !annualStorageReady() ||
        !annualEnabled() ||
        !orders?.some((o) => o.status === "paid" && o.interval === "one-time")
      )
        return json({ offer: null });
      await assertNoStripeSubscription(user);
      const to = getPaymentProduct("starter_yearly")!;
      return json({
        offer: {
          mode: "live",
          action: "create_checkout",
          subscriptionId: "",
          quote: {
            id: "annual-purchase",
            mode: "purchase",
            state: "quoted",
            effectiveAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 600000).toISOString(),
            dueToday: to.amount,
            annualAmount: to.amount,
            monthlyAmount: 0,
            currency: to.currency,
            annualCredits: to.credits,
            savings: 0,
          },
        },
      });
    }
    if (isAnnualPreviewOrder(order)) {
      const from = getPaymentProduct("starter_monthly")!,
        to = getPaymentProduct("starter_yearly")!;
      return json({
        offer: {
          mode: "preview",
          subscriptionId: order.sub_id,
          quote: {
            id: "preview-only",
            mode: "immediate",
            state: "quoted",
            effectiveAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 600000).toISOString(),
            dueToday: to.amount,
            annualAmount: to.amount,
            monthlyAmount: from.amount,
            currency: to.currency,
            annualCredits: to.credits,
            savings: from.amount * 12 - to.amount,
          },
        },
      });
    }
    if (
      !annualStorageReady() ||
      order.payment_provider !== "stripe" ||
      !/^sub_[A-Za-z0-9]+$/.test(order.sub_id || "")
    )
      return json({ offer: null });
    const state = await getAnnualState(user, order.sub_id!);
    if (
      state.change &&
      !["cancelled", "expired", "applied"].includes(state.change.state)
    )
      return json({
        offer: {
          mode: "live",
          subscriptionId: order.sub_id,
          quote: state.change,
        },
      });
    if (
      !annualEnabled() ||
      state.change?.state === "applied" ||
      order.product_id !== "starter_monthly"
    )
      return json({ offer: null });
    // Reuse the authoritative eligibility checks. A quote never schedules a change.
    return json({
      offer: {
        mode: "live",
        subscriptionId: order.sub_id,
        quote: await previewAnnual(user, order.sub_id!),
      },
    });
  } catch (error) {
    const code = error instanceof Error ? error.message : "UNKNOWN";
    if (
      [
        "NOT_ELIGIBLE",
        "NOT_FOUND",
        "CHANGE_IN_PROGRESS",
        "FEATURE_DISABLED",
      ].includes(code)
    )
      return json({ offer: null });
    console.error("annual offer unavailable", { code });
    return json({ error: "TEMPORARILY_UNAVAILABLE" }, 503);
  }
}
