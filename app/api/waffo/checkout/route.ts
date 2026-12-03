import { getSnowId } from "@/lib/hash";
import { getWaffoProduct, isWaffoConfigured, createWaffoCheckout } from "@/lib/payment/waffo";
import { respData, respErr } from "@/lib/resp";
import { insertOrder } from "@/models/order";
import { findUserByUuid } from "@/models/user";
import { getUserEmail, getUserUuid } from "@/services/user";
import type { Order } from "@/types/order";

export async function POST(request: Request) {
  try {
    if (!isWaffoConfigured()) {
      return Response.json({ code: -1, message: "Payment checkout is unavailable" }, { status: 503 });
    }
    const payload = await request.json();
    const product = getWaffoProduct(String(payload?.product_id || ""));
    if (!product) return respErr("invalid product_id");

    const userUuid = await getUserUuid();
    if (!userUuid) {
      return Response.json({ code: -1, message: "no auth, please sign-in" }, { status: 401 });
    }
    const user = await findUserByUuid(userUuid);
    const userEmail = (await getUserEmail()) || user?.email || "";
    if (!userEmail) return respErr("invalid user");

    const createdAt = new Date();
    const expiry = product.type === "onetime"
      ? new Date("9999-12-31T23:59:59.999Z")
      : new Date(createdAt);
    if (product.type === "subscription") {
      expiry.setUTCMonth(expiry.getUTCMonth() + (product.validMonths || 1));
    }
    const orderNo = getSnowId();
    const order: Order = {
      order_no: orderNo,
      created_at: createdAt.toISOString(),
      user_uuid: userUuid,
      user_email: userEmail,
      amount: product.amount,
      interval: product.type === "onetime"
        ? "one-time"
        : product.billingPeriod === "yearly" ? "year" : "month",
      expired_at: expiry.toISOString(),
      status: "created",
      credits: product.credits,
      currency: product.currency,
      product_id: product.businessProductId,
      product_name: product.name,
      valid_months: product.validMonths ?? undefined,
      payment_provider: "waffo",
      order_type: product.type === "subscription" ? "subscription_initial" : "one_time",
      subscription_status: product.type === "subscription" ? "pending" : undefined,
      order_detail: JSON.stringify({
        provider: "waffo",
        productId: product.waffoProductId,
        checkout_state: "creating",
      }),
    };
    await insertOrder(order);

    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || new URL(request.url).origin;
    const session = await createWaffoCheckout({
      productId: product.waffoProductId,
      currency: product.currency.toUpperCase(),
      buyerIdentity: userUuid,
      buyerEmail: userEmail,
      successUrl: `${baseUrl}/my-orders?payment=waffo&order_no=${encodeURIComponent(orderNo)}`,
      orderMerchantExternalId: orderNo,
      metadata: {
        project: "phototea",
        orderNo,
        userUuid,
        businessProductId: product.businessProductId,
        credits: String(product.credits),
      },
    });

    const { updateOrderWaffoSession } = await import("@/models/order");
    await updateOrderWaffoSession(orderNo, session.sessionId, JSON.stringify({
      provider: "waffo",
      productId: product.waffoProductId,
      checkout_state: "ready",
      session_id: session.sessionId,
      checkout_url: session.checkoutUrl,
      expires_at: session.expiresAt,
    }));

    return respData({
      order_no: orderNo,
      session_id: session.sessionId,
      checkout_url: session.checkoutUrl,
      expires_at: session.expiresAt,
    });
  } catch (error) {
    console.error("[Waffo][Checkout] failed", error instanceof Error ? error.message : "unknown error");
    return respErr("Unable to open secure checkout");
  }
}
