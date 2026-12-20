export const runtime = "nodejs";

import { locales } from "@/i18n/locale";
import { sanitizeCheckoutAnalyticsContext } from "@/lib/checkout-analytics";
import { resolveOrderUtmAttribution } from "@/lib/first-touch-attribution";
import {
  buildGuestCookieHeader,
  buildGuestFlagCookieHeader,
  ensureZeroCreditCheckoutGuest,
  isGuestEmail,
  signGuestToken,
} from "@/lib/guest-checkout-session";
import { getSnowId } from "@/lib/hash";
import {
  createCheckoutAttemptDetail,
  normalizeCheckoutAttemptId,
} from "@/lib/payment/checkout-attempt";
import {
  createWhopCheckout,
  getWhopProduct,
  isWhopConfigured,
  WhopCheckoutError,
} from "@/lib/payment/whop";
import { respData, respErr } from "@/lib/resp";
import {
  findOrderByCheckoutAttemptId,
  insertOrder,
  updateOrderWhopSession,
} from "@/models/order";
import { findUserByUuid } from "@/models/user";
import { getUserEmail, getUserUuid } from "@/services/user";
import type { Order } from "@/types/order";

const CANONICAL_SITE_ORIGIN = "https://www.affinitystudio.org";

function isDisallowedCallbackOrigin(candidate: string): boolean {
  return /(?:localhost|127\.0\.0\.1|0\.0\.0\.0|ngrok(?:-free)?\.(?:app|io))/i.test(
    candidate,
  );
}

function resolveReturnBaseUrl(req: Request): string {
  const configured = (
    process.env.NEXT_PUBLIC_BASE_URL ||
    process.env.NEXT_PUBLIC_WEB_URL ||
    ""
  )
    .trim()
    .replace(/\/$/, "");
  if (configured.startsWith("https://") && !isDisallowedCallbackOrigin(configured)) {
    return configured;
  }
  try {
    const reqOrigin = new URL(req.url).origin.replace(/\/$/, "");
    if (reqOrigin.startsWith("https://") && !isDisallowedCallbackOrigin(reqOrigin)) {
      return reqOrigin;
    }
  } catch {
    // fall back to canonical production domain
  }
  return CANONICAL_SITE_ORIGIN;
}

export async function POST(req: Request) {
  let trackedOrder: string | undefined;
  let stage = "validation";
  try {
    if (!isWhopConfigured()) {
      return Response.json(
        { code: -1, message: "Whop checkout is not configured" },
        { status: 503 },
      );
    }

    const body = (await req.json()) as Record<string, unknown>;
    const analyticsContext = sanitizeCheckoutAnalyticsContext(
      body?.analytics_context,
    );
    const product = getWhopProduct(String(body?.product_id || ""));
    if (!product) return respErr("invalid product_id");

    let checkoutAttemptId =
      normalizeCheckoutAttemptId(body?.checkout_attempt_id) ||
      `whop_${crypto.randomUUID()}`;

    let userUuid = await getUserUuid();
    let user = userUuid ? await findUserByUuid(userUuid) : undefined;
    let userEmail = (await getUserEmail()) || user?.email || "";
    let guestCookieHeader = "";
    let guestRecoveryToken = "";

    if (!userUuid || !userEmail) {
      const guest = await ensureZeroCreditCheckoutGuest(req, "affinitystudio.org");
      userUuid = guest.userUuid;
      userEmail = guest.userEmail;
      guestCookieHeader = buildGuestCookieHeader(guest.cookieValue);
      guestRecoveryToken = guest.recoveryToken;
      user = await findUserByUuid(userUuid);
    } else if (isGuestEmail(userEmail)) {
      guestRecoveryToken = await signGuestToken(userUuid, 2 * 60 * 60);
    }

    const existing = await findOrderByCheckoutAttemptId(
      userUuid,
      checkoutAttemptId,
    );
    if (existing) {
      checkoutAttemptId = `${checkoutAttemptId.slice(0, 56)}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`.slice(
        0,
        80,
      );
    }

    const now = new Date();
    const orderNo = getSnowId();
    const isOneTime = product.type === "onetime";
    const expiresAt = isOneTime
      ? new Date("9999-12-31T23:59:59.999Z")
      : new Date(now);
    if (!isOneTime) {
      expiresAt.setMonth(expiresAt.getMonth() + (product.validMonths || 1));
    }

    stage = "order_insert";
    const order: Order = {
      order_no: orderNo,
      created_at: now.toISOString(),
      user_uuid: userUuid,
      user_email: userEmail,
      amount: product.amount,
      interval: isOneTime
        ? "one-time"
        : product.billingPeriod === "yearly"
          ? "year"
          : "month",
      expired_at: expiresAt.toISOString(),
      status: "created",
      credits: product.credits,
      currency: product.currency,
      product_id: product.businessProductId,
      product_name: product.name,
      valid_months: product.validMonths ?? undefined,
      payment_provider: "whop",
      site_key: "affinitystudio",
      checkout_attempt_id: checkoutAttemptId,
      order_type: isOneTime ? "one_time" : "subscription_initial",
      subscription_status: isOneTime ? undefined : "pending",
      ...resolveOrderUtmAttribution(req.headers.get("cookie") || "", user),
      order_detail: createCheckoutAttemptDetail(checkoutAttemptId, {
        provider: "whop",
        checkout_state: "creating",
        analytics_context: analyticsContext,
      }),
    };

    await insertOrder(order);
    trackedOrder = orderNo;

    const requestedLocale =
      typeof body.locale === "string" &&
      (locales as readonly string[]).includes(body.locale)
        ? body.locale
        : "en";
    const localePrefix = requestedLocale === "en" ? "" : `/${requestedLocale}`;
    const baseUrl = resolveReturnBaseUrl(req);
    const rawSuccessPath = `${localePrefix}/pay-success/${encodeURIComponent(orderNo)}`;
    const redirectUrl = guestRecoveryToken
      ? `${baseUrl}/api/guest/recover?rt=${encodeURIComponent(guestRecoveryToken)}&next=${encodeURIComponent(rawSuccessPath)}`
      : `${baseUrl}${rawSuccessPath}`;

    stage = "provider_session";
    const metadata: Record<string, string> = {
      project: (process.env.PAYMENT_PROJECT_SLUG || "affinitystudio-org").trim(),
      site: "affinitystudio.org",
      orderNo,
      userUuid,
      businessProductId: product.businessProductId,
      credits: String(product.credits),
    };
    if (!isGuestEmail(userEmail)) {
      metadata.userEmail = userEmail;
    }

    const session = await createWhopCheckout({
      planId: product.whopPlanId,
      redirectUrl,
      metadata,
    });

    stage = "session_persistence";
    await updateOrderWhopSession(
      orderNo,
      session.sessionId,
      createCheckoutAttemptDetail(checkoutAttemptId, {
        provider: "whop",
        checkout_state: "ready",
        analytics_context: analyticsContext,
        session_id: session.sessionId,
        checkout_url: session.checkoutUrl,
        whop_plan_id: product.whopPlanId,
        whop_product_id: product.whopProductId,
      }) || "{}",
    );

    const res = respData({
      order_no: orderNo,
      session_id: session.sessionId,
      checkout_url: session.checkoutUrl,
    });
    if (guestCookieHeader) {
      res.headers.append("Set-Cookie", guestCookieHeader);
      res.headers.append("Set-Cookie", buildGuestFlagCookieHeader());
    }
    return res;
  } catch (error) {
    const failureStage =
      error instanceof WhopCheckoutError ? error.stage : stage;
    const code =
      error instanceof WhopCheckoutError ? error.code : "APPLICATION_ERROR";
    console.error("[Whop][Checkout]", {
      order: trackedOrder,
      stage: failureStage,
      code,
      message: error instanceof Error ? error.message : String(error),
    });
    return respErr("Unable to open secure checkout. Please try again.");
  }
}
