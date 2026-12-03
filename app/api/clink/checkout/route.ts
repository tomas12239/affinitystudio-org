export const runtime = "nodejs";

import { parseDeviceInfo } from "@/lib/device-parser";
import { resolveOrderUtmAttribution } from "@/lib/first-touch-attribution";
import { getSnowId } from "@/lib/hash";
import {
  createCheckoutAttemptDetail,
  normalizeCheckoutAttemptId,
  parseCheckoutAttemptDetail,
} from "@/lib/payment/checkout-attempt";
import { createClinkCheckoutSession } from "@/lib/payment/clink";
import { resolveClinkProduct } from "@/lib/payment/clink-catalog";
import { respData, respErr } from "@/lib/resp";
import { updateOrderClinkSession } from "@/models/clink-payment";
import {
  findOrderByCheckoutAttemptId,
  insertOrder,
} from "@/models/order";
import { findUserByUuid } from "@/models/user";
import { getUserEmail, getUserUuid } from "@/services/user";
import type { Order } from "@/types/order";

function getExpiry(interval: string, validMonths: number | null) {
  if (interval === "one-time") return "9999-12-31T23:59:59.999Z";
  const expiry = new Date();
  expiry.setMonth(expiry.getMonth() + (validMonths || 1));
  return expiry.toISOString();
}

function getTrustedBaseUrl(req: Request) {
  const configured = process.env.NEXT_PUBLIC_BASE_URL?.trim();
  if (configured) return new URL(configured).origin;
  return new URL(req.url).origin;
}

function getSafeCancelUrl(baseUrl: string, candidate: unknown) {
  const fallback = new URL("/pricing?from=clink&status=cancel", baseUrl);
  if (typeof candidate !== "string") return fallback.toString();
  try {
    const parsed = new URL(candidate, baseUrl);
    return parsed.origin === new URL(baseUrl).origin
      ? parsed.toString()
      : fallback.toString();
  } catch {
    return fallback.toString();
  }
}

export async function POST(req: Request) {
  try {
    if (process.env.CLINK_CHECKOUT_ENABLED !== "true") {
      return respErr("Clink checkout is unavailable");
    }

    const input = (await req.json()) as Record<string, unknown>;
    const product = resolveClinkProduct(input.product_id);
    const checkoutAttemptId = normalizeCheckoutAttemptId(
      input.checkout_attempt_id,
    );

    const userUuid = await getUserUuid();
    if (!userUuid) {
      return Response.json(
        { code: -1, message: "no auth, please sign-in" },
        { status: 401 },
      );
    }

    const user = await findUserByUuid(userUuid);
    const userEmail = (await getUserEmail()) || user?.email || "";
    if (!userEmail) return respErr("invalid user");

    if (checkoutAttemptId) {
      const existing = await findOrderByCheckoutAttemptId(
        userUuid,
        checkoutAttemptId,
      );
      if (
        existing?.payment_provider === "clink" &&
        existing.product_id === product.productKey
      ) {
        const detail = parseCheckoutAttemptDetail(existing);
        if (
          existing.clink_session_id &&
          typeof detail.checkout_url === "string"
        ) {
          return respData({
            order_no: existing.order_no,
            session_id: existing.clink_session_id,
            checkout_url: detail.checkout_url,
          });
        }
        return Response.json(
          { code: 1, message: "Clink checkout is still being created" },
          { status: 202, headers: { "Retry-After": "2" } },
        );
      }
    }

    const orderNo = String(getSnowId());
    const createdAt = new Date().toISOString();
    const userAgent = req.headers.get("user-agent") || "";
    const deviceInfo = parseDeviceInfo(
      userAgent,
      input.screen_width ? Number(input.screen_width) : undefined,
      input.screen_height ? Number(input.screen_height) : undefined,
    );

    const order: Order = {
      order_no: orderNo,
      created_at: createdAt,
      user_uuid: userUuid,
      user_email: userEmail,
      amount: product.amountMinor,
      interval: product.interval,
      expired_at: getExpiry(product.interval, product.validMonths),
      status: "created",
      credits: product.credits,
      currency: product.currency.toLowerCase(),
      product_id: product.productKey,
      product_name: product.productName,
      valid_months: product.validMonths ?? undefined,
      payment_provider: "clink",
      order_type:
        product.interval === "one-time"
          ? "one_time"
          : "subscription_initial",
      subscription_status:
        product.interval === "one-time" ? undefined : "pending",
      order_detail: createCheckoutAttemptDetail(checkoutAttemptId, {
        checkout_state: "creating",
        catalog_product_id: product.productId,
        catalog_price_id: product.priceId,
      }),
      ...resolveOrderUtmAttribution(req.headers.get("cookie") || "", user),
      ...deviceInfo,
    };
    await insertOrder(order);

    const baseUrl = getTrustedBaseUrl(req);
    const session = await createClinkCheckoutSession({
      customerEmail: userEmail,
      referenceCustomerId: userUuid,
      originalAmount: product.amountMajor,
      originalCurrency: product.currency,
      merchantReferenceId: orderNo,
      productId: product.productId,
      priceId: product.priceId,
      uiMode: "hostedPage",
      successUrl: new URL(
        `/pricing?from=clink&status=return&order_no=${encodeURIComponent(orderNo)}`,
        baseUrl,
      ).toString(),
      cancelUrl: getSafeCancelUrl(baseUrl, input.cancel_url),
      allowPromotionCodes: true,
    });

    if (!session.sessionId || !session.url) {
      throw new Error("Clink checkout response is incomplete");
    }

    await updateOrderClinkSession({
      orderNo,
      sessionId: session.sessionId,
      orderDetail:
        createCheckoutAttemptDetail(checkoutAttemptId, {
          checkout_state: "ready",
          checkout_url: session.url,
          session_id: session.sessionId,
          catalog_product_id: product.productId,
          catalog_price_id: product.priceId,
        }) || "{}",
    });

    return respData({
      order_no: orderNo,
      session_id: session.sessionId,
      checkout_url: session.url,
    });
  } catch (error) {
    console.error("[Clink][Checkout] request failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return respErr("Clink checkout could not be started");
  }
}
