import { getSnowId } from "@/lib/hash";
import { respData, respErr } from "@/lib/resp";
import { insertOrder, updateOrderPayPalSession } from "@/models/order";
import { createPayPalOrder, approvalUrl } from "@/lib/payment/paypal";
import { getPaymentProduct } from "@/lib/payment/catalog";
import { findUserByUuid } from "@/models/user";
import { getUserEmail, getUserUuid } from "@/services/user";
import { Order } from "@/types/order";
import {
  createCheckoutAttemptDetail,
  normalizeCheckoutAttemptId,
} from "@/lib/payment/checkout-attempt";
import { resolveOrderUtmAttribution } from "@/lib/first-touch-attribution";
import { sanitizeCheckoutAnalyticsContext } from "@/lib/checkout-analytics";

export async function POST(req: Request) {
  let attemptId: string | undefined;
  try {
    const { product_id, checkout_attempt_id, analytics_context } =
      await req.json();
    attemptId = normalizeCheckoutAttemptId(checkout_attempt_id);
    const analyticsContext =
      sanitizeCheckoutAnalyticsContext(analytics_context);
    const product = getPaymentProduct(String(product_id || ""));
    if (!product || product.interval !== "one-time") return respErr("invalid params");
    const user_uuid = await getUserUuid();
    if (!user_uuid) return Response.json({ code: -1, message: "no auth, please sign-in" }, { status: 401 });
    const user = await findUserByUuid(user_uuid);
    let user_email = await getUserEmail();
    if (!user_email) user_email = user?.email || "";
    if (!user_email) return respErr("invalid user");
    const orderAttribution = resolveOrderUtmAttribution(
      req.headers.get("cookie") || "",
      user
    );

    const order_no = getSnowId();
    const order: Order = {
      order_no, created_at: new Date().toISOString(), user_uuid, user_email, amount: product.amount, interval: product.interval,
      expired_at: new Date("9999-12-31T23:59:59.999Z").toISOString(), status: "created",
      credits: product.credits, currency: product.currency, product_id: product.product_id, product_name: product.product_name, valid_months: product.valid_months ?? undefined, payment_provider: "paypal",
      ...orderAttribution,
      order_detail: createCheckoutAttemptDetail(attemptId, {
        checkout_state: "creating",
        analytics_context: analyticsContext,
      }),
    };
    await insertOrder(order);
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || new URL(req.url).origin;
    const payment = await createPayPalOrder({
      intent: "CAPTURE",
      purchase_units: [{ reference_id: order_no, custom_id: order_no, description: product.product_name, amount: { currency_code: "USD", value: (product.amount / 100).toFixed(2) } }],
      payment_source: { paypal: { experience_context: { return_url: `${baseUrl}/api/paypal/capture?order_no=${encodeURIComponent(order_no)}`, cancel_url: process.env.NEXT_PUBLIC_PAY_CANCEL_URL || `${baseUrl}/pricing`, user_action: "PAY_NOW" } } },
    });
    const url = approvalUrl(payment);
    if (!url) throw new Error("PayPal did not return an approval URL");
    await updateOrderPayPalSession(order_no, payment.id, createCheckoutAttemptDetail(attemptId, {
        ...payment,
        checkout_state: "ready",
        order_id: payment.id,
        approval_url: url,
        analytics_context: analyticsContext,
      }) || JSON.stringify({
        ...payment,
        analytics_context: analyticsContext,
      }));
    return respData({ order_id: payment.id, order_no, approval_url: url });
  } catch (error: any) {
    console.error("PayPal order failed", error);
    return respErr(error.message || "PayPal checkout failed");
  }
}
