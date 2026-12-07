export const runtime = "nodejs";

import { isSupportedLocale, normalizeLocale } from "@/i18n/locale";
import { resolveOrderUtmAttribution } from "@/lib/first-touch-attribution";
import { getSnowId } from "@/lib/hash";
import {
  createCheckoutAttemptDetail,
  normalizeCheckoutAttemptId,
  parseCheckoutAttemptDetail,
} from "@/lib/payment/checkout-attempt";
import {
  createAnywayCheckoutSession,
  isAnywayCheckoutReady,
} from "@/lib/payment/anyway";
import { getPaymentProduct } from "@/lib/payment/catalog";
import { respData, respErr } from "@/lib/resp";
import {
  findOrderByCheckoutAttemptId,
  insertOrder,
  updateOrderAnywaySession,
  updateOrderFromAnyway,
} from "@/models/order";
import { findUserByUuid } from "@/models/user";
import { getUserEmail, getUserUuid } from "@/services/user";
import type { Order } from "@/types/order";

function expiresAt(interval: string, validMonths: number | null) {
  if (interval === "one-time") return "9999-12-31T23:59:59.999Z";
  const value = new Date();
  value.setMonth(value.getMonth() + (validMonths || 1));
  return value.toISOString();
}

function resolveReturnBaseUrl(req: Request): string {
  const configured = (
    process.env.NEXT_PUBLIC_BASE_URL ||
    process.env.NEXT_PUBLIC_WEB_URL ||
    ""
  )
    .trim()
    .replace(/\/$/, "");
  if (configured.startsWith("https://")) return configured;
  const origin = new URL(req.url).origin.replace(/\/$/, "");
  return origin;
}

function resolveRequestLocale(req: Request, bodyLocale: unknown): string {
  if (typeof bodyLocale === "string" && isSupportedLocale(bodyLocale)) {
    return normalizeLocale(bodyLocale);
  }
  const cookieHeader = req.headers.get("cookie") || "";
  const cookieMatch = cookieHeader.match(/(?:^|;\s*)NEXT_LOCALE=([^;]+)/);
  if (cookieMatch?.[1] && isSupportedLocale(cookieMatch[1])) {
    return normalizeLocale(cookieMatch[1]);
  }
  return "en";
}

export async function POST(req: Request) {
  let createdOrderNo: string | undefined;
  let createdAttemptId: string | undefined;
  try {
    if (!isAnywayCheckoutReady()) {
      return respErr("Anyway checkout is not enabled");
    }
    const body = (await req.json()) as Record<string, unknown>;
    const productId = typeof body.product_id === "string" ? body.product_id : "";
    const product = getPaymentProduct(productId);
    if (!product) return respErr("invalid product_id");
    const checkoutAttemptId = normalizeCheckoutAttemptId(body.checkout_attempt_id);
    if (!checkoutAttemptId) return respErr("invalid checkout_attempt_id");

    const userUuid = await getUserUuid();
    if (!userUuid) return respErr("no auth, please sign-in");
    const user = await findUserByUuid(userUuid);
    const userEmail = (await getUserEmail()) || user?.email;
    if (!userEmail) return respErr("invalid user");

    const existing = await findOrderByCheckoutAttemptId(userUuid, checkoutAttemptId);
    if (existing) {
      if (existing.payment_provider !== "anyway" || existing.product_id !== productId) {
        return respErr("checkout attempt conflict");
      }
      const detail = parseCheckoutAttemptDetail(existing);
      if (typeof detail.checkout_url === "string") {
        return respData({
          order_no: existing.order_no,
          session_id:
            typeof detail.anyway_checkout_session_id === "string"
              ? detail.anyway_checkout_session_id
              : existing.order_no,
          checkout_url: detail.checkout_url,
        });
      }
      if (existing.anyway_status === "failed") {
        return respErr("Previous checkout session failed, please try again");
      }
      return respErr("checkout attempt is still processing");
    }

    const orderNo = getSnowId();
    createdOrderNo = orderNo;
    createdAttemptId = checkoutAttemptId;
    const createdAt = new Date().toISOString();
    const attribution = resolveOrderUtmAttribution(
      req.headers.get("cookie") || "",
      user,
    );
    const order: Order = {
      order_no: orderNo,
      created_at: createdAt,
      user_uuid: userUuid,
      user_email: userEmail,
      amount: product.amount,
      interval: product.interval,
      expired_at: expiresAt(product.interval, product.valid_months),
      status: "created",
      credits: product.credits,
      currency: product.currency,
      product_id: product.product_id,
      product_name: product.product_name,
      valid_months: product.valid_months ?? undefined,
      payment_provider: "anyway",
      checkout_attempt_id: checkoutAttemptId,
      ...attribution,
      order_detail: createCheckoutAttemptDetail(checkoutAttemptId, {
        checkout_state: "creating",
      }),
    };
    await insertOrder(order);

    const baseUrl = resolveReturnBaseUrl(req);
    const requestLocale = resolveRequestLocale(req, body.locale);
    const localePrefix = requestLocale === "en" ? "" : `/${requestLocale}`;
    const successUrl = `${baseUrl}${localePrefix}/pay-success/${encodeURIComponent(orderNo)}`;
    const cancelUrl = `${baseUrl}${localePrefix}/pricing/`;

    const {
      product: anywayProduct,
      sessionId,
      checkoutUrl,
    } = await createAnywayCheckoutSession({
      localProductId: product.product_id,
      orderNo,
      userUuid,
      customerEmail: userEmail,
      amount: product.amount,
      currency: product.currency,
      interval: product.interval,
      successUrl,
      cancelUrl,
      checkoutAttemptId,
    });

    const detail =
      createCheckoutAttemptDetail(checkoutAttemptId, {
        checkout_state: "ready",
        checkout_url: checkoutUrl,
        anyway_product_id: anywayProduct.productId,
        anyway_checkout_session_id: sessionId,
      }) || "{}";
    await updateOrderAnywaySession({
      orderNo,
      productId: anywayProduct.productId,
      orderDetail: detail,
    });

    return respData({
      order_no: orderNo,
      session_id: sessionId,
      checkout_url: checkoutUrl,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    console.error("[Anyway][Checkout] failed", { message });
    if (createdOrderNo && createdAttemptId) {
      try {
        await updateOrderFromAnyway(createdOrderNo, {
          anyway_status: "failed",
          order_detail:
            createCheckoutAttemptDetail(createdAttemptId, {
              checkout_state: "failed",
              error: message.slice(0, 180),
            }) || "{}",
        });
      } catch {
        // Best-effort failure marker on pending row; never fall back to payment link.
      }
    }
    return respErr("Anyway checkout could not be started");
  }
}
