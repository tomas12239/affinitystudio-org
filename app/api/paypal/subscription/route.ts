import { getSnowId } from "@/lib/hash";
import { getPaymentProduct } from "@/lib/payment/catalog";
import { approvalUrl, createPayPalSubscription } from "@/lib/payment/paypal";
import { respData, respErr } from "@/lib/resp";
import { getFixedPayPalPlan } from "@/models/paypal-plan-catalog";
import { insertOrder, updateOrderPayPalSubscriptionSession } from "@/models/order";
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
    if (!product || product.interval === "one-time") return respErr("invalid params");

    const user_uuid = await getUserUuid();
    if (!user_uuid) {
      return Response.json({ code: -1, message: "no auth, please sign-in" }, { status: 401 });
    }
    const user = await findUserByUuid(user_uuid);
    let user_email = await getUserEmail();
    if (!user_email) user_email = user?.email || "";
    if (!user_email) return respErr("invalid user");
    const orderAttribution = resolveOrderUtmAttribution(
      req.headers.get("cookie") || "",
      user
    );

    // The fixed catalog is checked before an order is inserted so a missing or
    // mismatched Plan never creates an abandoned local order.
    const fixedPlan = await getFixedPayPalPlan(product.product_id);
    const now = new Date();
    const expires = new Date(now);
    expires.setMonth(now.getMonth() + (product.valid_months || 0));
    const order_no = getSnowId();
    const order: Order = {
      order_no,
      created_at: now.toISOString(),
      user_uuid,
      user_email,
      amount: product.amount,
      interval: product.interval,
      expired_at: expires.toISOString(),
      status: "created",
      credits: product.credits,
      currency: product.currency,
      product_id: product.product_id,
      product_name: product.product_name,
      valid_months: product.valid_months ?? undefined,
      payment_provider: "paypal",
      paypal_plan_id: fixedPlan.paypal_plan_id,
      paypal_plan_key: fixedPlan.plan_key,
      paypal_catalog_version: fixedPlan.catalog_version,
      ...orderAttribution,
      order_detail: createCheckoutAttemptDetail(attemptId, {
        checkout_state: "creating",
        analytics_context: analyticsContext,
      }),
    };
    await insertOrder(order);

    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || new URL(req.url).origin;
    const subscription = await createPayPalSubscription(
      {
        plan_id: fixedPlan.paypal_plan_id,
        custom_id: order_no,
        subscriber: { email_address: user_email },
        application_context: {
          brand_name: process.env.NEXT_PUBLIC_PROJECT_NAME || "AffinityStudio",
          shipping_preference: "NO_SHIPPING",
          return_url: `${baseUrl}/api/paypal/subscription/confirm?order_no=${encodeURIComponent(order_no)}`,
          cancel_url: process.env.NEXT_PUBLIC_PAY_CANCEL_URL || `${baseUrl}/#pricing`,
          user_action: "SUBSCRIBE_NOW",
        },
      },
      `subscription_${order_no}`
    );
    const url = approvalUrl(subscription);
    if (!url) throw new Error("PayPal did not return an approval URL");

    const orderDetail = createCheckoutAttemptDetail(attemptId, {
      checkout_flow: "fixed_plan_v1",
      catalog_version: fixedPlan.catalog_version,
      plan_key: fixedPlan.plan_key,
      plan_id: fixedPlan.paypal_plan_id,
      paypal_product_id: fixedPlan.paypal_product_id,
      subscription_id: subscription.id,
      status: subscription.status || "APPROVAL_PENDING",
      approval_url: url,
      checkout_state: "ready",
      analytics_context: analyticsContext,
      }) || JSON.stringify({
      checkout_flow: "fixed_plan_v1",
      catalog_version: fixedPlan.catalog_version,
      plan_key: fixedPlan.plan_key,
      plan_id: fixedPlan.paypal_plan_id,
      paypal_product_id: fixedPlan.paypal_product_id,
      subscription_id: subscription.id,
      status: subscription.status || "APPROVAL_PENDING",
      approval_url: url,
      analytics_context: analyticsContext,
    });
    await updateOrderPayPalSubscriptionSession(order_no, {
      subscriptionId: subscription.id,
      status: subscription.status || "APPROVAL_PENDING",
      planId: fixedPlan.paypal_plan_id,
      planKey: fixedPlan.plan_key,
      catalogVersion: fixedPlan.catalog_version,
      orderDetail,
    });

    return respData({
      plan_id: fixedPlan.paypal_plan_id,
      subscription_id: subscription.id,
      approval_url: url,
      order_no,
    });
  } catch (error: any) {
    console.error("PayPal subscription failed", error);
    const friendly = String(error?.message || "").startsWith("subscription_")
      ? "Selected subscription is temporarily unavailable. Please refresh and try again."
      : error?.message || "PayPal subscription failed";
    return respErr(friendly);
  }
}
