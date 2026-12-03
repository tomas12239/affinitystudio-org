import { getPayPalOrder, getPayPalSubscription, verifyPayPalWebhook } from "@/lib/payment/paypal";
import {
  findOrderByPayPalOrderId,
  findOrderBySubId,
  updateLatestOrderSubscriptionLifecycle,
  updateOrderPayPalSubscription,
} from "@/models/order";
import { handlePayPalOrder } from "@/services/order";

const SUBSCRIPTION_STATUS_EVENTS = new Set([
  "BILLING.SUBSCRIPTION.CANCELLED",
  "BILLING.SUBSCRIPTION.PAYMENT.FAILED",
  "BILLING.SUBSCRIPTION.SUSPENDED",
  "BILLING.SUBSCRIPTION.EXPIRED",
]);

export async function POST(req: Request) {
  try {
    const event = await req.json();
    if (!(await verifyPayPalWebhook(req.headers, event))) {
      return Response.json({ error: "invalid webhook signature" }, { status: 400 });
    }

    if (event.event_type === "PAYMENT.CAPTURE.COMPLETED") {
      const paypalOrderId = event.resource?.supplementary_data?.related_ids?.order_id;
      const order = paypalOrderId && await findOrderByPayPalOrderId(paypalOrderId);
      if (order) await handlePayPalOrder(order.order_no, await getPayPalOrder(paypalOrderId));
    }

    if (event.event_type === "BILLING.SUBSCRIPTION.ACTIVATED") {
      const order = event.resource?.id && await findOrderBySubId(event.resource.id);
      if (order) {
        const subscription = await getPayPalSubscription(event.resource.id);
        const expectedPlanId = order.paypal_plan_id;
        if (!expectedPlanId || subscription.plan_id !== expectedPlanId) {
          throw new Error("subscription_plan_mismatch");
        }
        if (subscription.id !== order.sub_id || subscription.custom_id !== order.order_no) {
          throw new Error("subscription_order_mismatch");
        }
        await updateOrderPayPalSubscription(
          order.order_no,
          event.resource.id,
          subscription.status || "ACTIVE",
          JSON.stringify(subscription)
        );
        await handlePayPalOrder(order.order_no, subscription);
      }
    }

    if (SUBSCRIPTION_STATUS_EVENTS.has(event.event_type) && event.resource?.id) {
      const status = event.event_type.endsWith("CANCELLED")
        ? "cancelled"
        : event.event_type.endsWith("SUSPENDED")
          ? "suspended"
          : event.event_type.endsWith("EXPIRED")
            ? "expired"
            : "past_due";
      await updateLatestOrderSubscriptionLifecycle(event.resource.id, {
        subscription_status: status,
        cancel_at_period_end: false,
        provider_event_id: event.id,
        ...(status === "cancelled"
          ? {
              cancellation_source: "paypal",
              cancellation_reason: "provider_cancelled",
              cancellation_requested_at: new Date().toISOString(),
              cancelled_at: new Date().toISOString(),
            }
          : {}),
      });
    }

    return Response.json({ ok: true });
  } catch (error) {
    console.error("PayPal webhook failed", error);
    return Response.json({ error: "webhook handling failed" }, { status: 500 });
  }
}
