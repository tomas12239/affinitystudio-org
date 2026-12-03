import { getPayPalSubscription, mapPayPalSubscriptionStatus } from "@/lib/payment/paypal";
import { findOrderByOrderNo, updateOrderPayPalSubscription } from "@/models/order";
import { handlePayPalOrder } from "@/services/order";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const orderNo = url.searchParams.get("order_no");
  const returnedSubscriptionId = url.searchParams.get("subscription_id");
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || url.origin;
  try {
    if (!orderNo) throw new Error("missing order number");
    const order = await findOrderByOrderNo(orderNo);
    if (!order?.sub_id || !order.paypal_plan_id) throw new Error("subscription not found");
    if (returnedSubscriptionId && returnedSubscriptionId !== order.sub_id) {
      throw new Error("subscription_id_mismatch");
    }

    const subscription = await getPayPalSubscription(order.sub_id);
    if (subscription.id !== order.sub_id) throw new Error("subscription_id_mismatch");
    if (subscription.plan_id !== order.paypal_plan_id) throw new Error("plan_mismatch");
    if (subscription.custom_id !== orderNo) throw new Error("subscription_order_mismatch");

    await updateOrderPayPalSubscription(
      orderNo,
      order.sub_id,
      subscription.status || "UNKNOWN",
      JSON.stringify(subscription)
    );
    if (mapPayPalSubscriptionStatus(subscription.status) === "active") {
      await handlePayPalOrder(orderNo, subscription);
    }
    return Response.redirect(process.env.NEXT_PUBLIC_PAY_SUCCESS_URL || `${baseUrl}/my-orders`, 303);
  } catch (error) {
    console.error("PayPal subscription confirmation failed", error);
    return Response.redirect(process.env.NEXT_PUBLIC_PAY_FAIL_URL || `${baseUrl}/pricing`, 303);
  }
}
