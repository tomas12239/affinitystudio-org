export const runtime = "nodejs";

import { sanitizeDeviceInfo } from "@/lib/device-info";
import { resolveOrderUtmAttribution } from "@/lib/first-touch-attribution";
import { getSnowId } from "@/lib/hash";
import {
  createCheckoutAttemptDetail,
  normalizeCheckoutAttemptId,
  parseCheckoutAttemptDetail,
} from "@/lib/payment/checkout-attempt";
import {
  getDodoClient,
  getDodoProjectSlug,
  resolveDodoProduct,
  validateDodoProductConfiguration,
} from "@/lib/payment/dodo";
import { isPublicPaymentProviderEnabled } from "@/lib/payment/provider-policy";
import {
  resolveCheckoutCountry,
  resolveDodoRegionalCheckout,
} from "@/lib/payment/checkout-localization";
import { respData, respErr } from "@/lib/resp";
import {
  findOrderByCheckoutAttemptId,
  insertOrder,
  updateOrderDodoSession,
} from "@/models/order";
import { findUserByUuid } from "@/models/user";
import { getUserEmail, getUserUuid } from "@/services/user";
import type { Order } from "@/types/order";

function sameOriginUrl(baseUrl: string, candidate: unknown, fallbackPath: string) {
  const base = new URL(baseUrl).origin;
  const fallback = new URL(fallbackPath, base).toString();
  if (typeof candidate !== "string") return fallback;
  try {
    const url = new URL(candidate, base);
    return url.origin === base ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}

function getExpiry(interval: string, validMonths: number | null) {
  if (interval === "one-time") return "9999-12-31T23:59:59.999Z";
  const expiry = new Date();
  expiry.setMonth(expiry.getMonth() + (validMonths || 1));
  return expiry.toISOString();
}

export async function POST(req: Request) {
  if (!isPublicPaymentProviderEnabled("dodo")) {
    return Response.json({ error: "Not Found" }, { status: 404 });
  }

  try {
    const input = (await req.json()) as Record<string, unknown>;
    const checkoutAttemptId = normalizeCheckoutAttemptId(
      input.checkout_attempt_id,
    );
    const product = resolveDodoProduct(input.product_id);

    const userUuid = await getUserUuid();
    if (!userUuid) {
      return Response.json(
        { code: -1, message: "no auth, please sign-in" },
        { status: 401 },
      );
    }

    const user = await findUserByUuid(userUuid);
    const checkoutCountry = resolveCheckoutCountry(
      req.headers,
      user?.country_code,
    );
    const regionalCheckout = resolveDodoRegionalCheckout(checkoutCountry, product.interval);
    const userEmail = (await getUserEmail()) || user?.email || "";
    if (!userEmail) return respErr("invalid user");

    if (checkoutAttemptId) {
      const existing = await findOrderByCheckoutAttemptId(
        userUuid,
        checkoutAttemptId,
      );
      if (
        existing?.payment_provider === "dodo" &&
        existing.product_id === product.product_id
      ) {
        const detail = parseCheckoutAttemptDetail(existing);
        if (
          existing.dodo_checkout_session_id &&
          typeof detail.checkout_url === "string"
        ) {
          return respData({
            order_no: existing.order_no,
            session_id: existing.dodo_checkout_session_id,
            checkout_url: detail.checkout_url,
          });
        }
        return Response.json(
          { code: 1, message: "Dodo checkout is still being created" },
          { status: 202, headers: { "Retry-After": "2" } },
        );
      }
    }

    await validateDodoProductConfiguration(product);
    const dodo = getDodoClient();
    let orderAmount = product.amount;
    let orderCurrency: string = product.currency;

    if (regionalCheckout.adaptiveCurrency) {
      const preview = await dodo.checkoutSessions.preview({
        product_cart: [{ product_id: product.dodoProductId, quantity: 1 }],
        billing_currency: regionalCheckout.billingCurrency,
        billing_address: regionalCheckout.billingAddress,
        allowed_payment_method_types: regionalCheckout.paymentMethods,
      });
      if (preview.currency.toUpperCase() !== regionalCheckout.billingCurrency) {
        throw new Error("Dodo Adaptive Currency returned an unexpected currency");
      }
      orderCurrency = preview.currency.toLowerCase();
      orderAmount =
        preview.product_cart[0]?.discounted_price ??
        preview.current_breakup.subtotal;
    }

    const configuredBase = process.env.NEXT_PUBLIC_BASE_URL?.trim();
    const baseUrl = configuredBase
      ? new URL(configuredBase).origin
      : new URL(req.url).origin;
    const orderNo = String(getSnowId());
    const order: Order = {
      order_no: orderNo,
      created_at: new Date().toISOString(),
      user_uuid: userUuid,
      user_email: userEmail,
      amount: orderAmount,
      interval: product.interval,
      expired_at: getExpiry(product.interval, product.valid_months),
      status: "created",
      credits: product.credits,
      currency: orderCurrency,
      product_id: product.product_id,
      product_name: product.product_name,
      valid_months: product.valid_months ?? undefined,
      payment_provider: "dodo",
      order_type:
        product.interval === "one-time"
          ? "one_time"
          : "subscription_initial",
      subscription_status:
        product.interval === "one-time" ? undefined : "pending",
      order_detail: createCheckoutAttemptDetail(checkoutAttemptId, {
        checkout_state: "creating",
        dodo_product_id: product.dodoProductId,
        checkout_country: checkoutCountry || "unknown",
        checkout_currency: orderCurrency,
      }),
      ...resolveOrderUtmAttribution(req.headers.get("cookie") || "", user),
      ...sanitizeDeviceInfo(input.device_info),
    };
    await insertOrder(order);

    const session = await dodo.checkoutSessions.create({
      product_cart: [{ product_id: product.dodoProductId, quantity: 1 }],
      customer: { email: userEmail, name: user?.nickname || userEmail },
      billing_currency: regionalCheckout.billingCurrency,
      billing_address: regionalCheckout.billingAddress,
      allowed_payment_method_types: regionalCheckout.paymentMethods,
      minimal_address: regionalCheckout.minimalAddress,
      customization: regionalCheckout.forceLanguage
        ? { force_language: regionalCheckout.forceLanguage }
        : undefined,
      return_url: sameOriginUrl(
        baseUrl,
        input.return_url,
        "/my-orders?payment_provider=dodo",
      ),
      cancel_url: sameOriginUrl(baseUrl, input.cancel_url, "/pricing"),
      metadata: {
        project: getDodoProjectSlug(),
        order_no: orderNo,
        user_uuid: userUuid,
        product_id: product.product_id,
        credits: String(product.credits),
        checkout_country: checkoutCountry || "unknown",
        checkout_currency: orderCurrency,
      },
      feature_flags: {
        allow_currency_selection: false,
        allow_discount_code: true,
        redirect_immediately: true,
      },
    });

    if (!session.session_id || !session.checkout_url) {
      throw new Error("Dodo checkout response is incomplete");
    }

    await updateOrderDodoSession({
      orderNo,
      sessionId: session.session_id,
      orderDetail:
        createCheckoutAttemptDetail(checkoutAttemptId, {
          checkout_state: "ready",
          checkout_url: session.checkout_url,
          session_id: session.session_id,
          dodo_product_id: product.dodoProductId,
        }) || "{}",
    });

    return respData({
      order_no: orderNo,
      session_id: session.session_id,
      checkout_url: session.checkout_url,
    });
  } catch (error) {
    console.error("[Dodo][Checkout] request failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return respErr("Dodo checkout could not be started");
  }
}
