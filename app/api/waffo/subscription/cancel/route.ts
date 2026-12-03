import { cancelWaffoSubscription, isWaffoConfigured } from "@/lib/payment/waffo";
import { findOrderBySubId, updateLatestOrderSubscriptionLifecycle } from "@/models/order";
import { getUserUuid } from "@/services/user";

export async function POST(request: Request) {
  try {
    if (!isWaffoConfigured()) {
      return Response.json({ error: "Payment provider is unavailable" }, { status: 503 });
    }
    const userUuid = await getUserUuid();
    if (!userUuid) return Response.json({ error: "Authentication required" }, { status: 401 });
    const payload = await request.json();
    const providerOrderId = String(payload?.order_id || "");
    if (!providerOrderId) return Response.json({ error: "Invalid subscription" }, { status: 400 });
    const order = await findOrderBySubId(providerOrderId);
    if (!order || order.user_uuid !== userUuid || order.payment_provider !== "waffo") {
      return Response.json({ error: "Subscription not found" }, { status: 404 });
    }
    const result = await cancelWaffoSubscription(providerOrderId);
    const requestedAt = new Date().toISOString();
    await updateLatestOrderSubscriptionLifecycle(providerOrderId, {
      subscription_status: result.status === "canceled" ? "cancelled" : "cancel_scheduled",
      cancel_at_period_end: result.status !== "canceled",
      cancellation_reason: String(payload?.reason || "Customer requested cancellation").slice(0, 500),
      cancellation_source: "waffo",
      cancellation_requested_at: requestedAt,
      ...(result.status === "canceled" ? { cancelled_at: requestedAt } : {}),
    });
    return Response.json({ ok: true, order_id: result.orderId, status: result.status });
  } catch (error) {
    console.error("[Waffo][Subscription] cancellation failed", error);
    return Response.json({ error: "Unable to cancel subscription" }, { status: 500 });
  }
}
