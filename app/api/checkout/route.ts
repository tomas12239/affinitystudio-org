import { sanitizeCheckoutAnalyticsContext } from "@/lib/checkout-analytics";
import { billingDb, withBillingLock } from "@/services/billing/annual-store";
import { getTableName } from "@/models/db";
import { handleOrderSession } from "@/services/order";
import {
  annualEnabled,
  annualStorageReady,
} from "@/services/billing/annual-change";

import { getUserEmail, getUserUuid } from "@/services/user";
import { insertOrder, updateOrderSession } from "@/models/order";
import { respData, respErr } from "@/lib/resp";

import { Order } from "@/types/order";
import Stripe from "stripe";
import { findUserByUuid } from "@/models/user";
import { getSnowId } from "@/lib/hash";
import { getPaymentProduct } from "@/lib/payment/catalog";
import {
  resolveCheckoutCountry,
  stripeAdaptivePricing,
} from "@/lib/payment/checkout-localization";
import {
  createCheckoutAttemptDetail,
  normalizeCheckoutAttemptId,
} from "@/lib/payment/checkout-attempt";
import { resolveOrderUtmAttribution } from "@/lib/first-touch-attribution";

async function createCheckout(req: Request) {
  try {
    let { product_id, cancel_url, checkout_attempt_id, analytics_context } = await req.json();
    const analyticsContext = sanitizeCheckoutAnalyticsContext(analytics_context);
    const checkoutAttemptId = normalizeCheckoutAttemptId(checkout_attempt_id);
    const productSpec = getPaymentProduct(String(product_id || ""));
    if (!productSpec) return respErr("invalid product_id");
    const { credits, currency, amount, interval, product_name, valid_months } =
      productSpec;

    if (!cancel_url) {
      cancel_url = `${
        process.env.NEXT_PUBLIC_PAY_CANCEL_URL ||
        process.env.NEXT_PUBLIC_BASE_URL
      }`;
    }

    const is_subscription = interval === "month" || interval === "year";

    if (interval === "year" && valid_months !== 12) {
      return respErr("invalid valid_months");
    }

    if (interval === "month" && valid_months !== 1) {
      return respErr("invalid valid_months");
    }

    const user_uuid = await getUserUuid();
    if (!user_uuid) {
      return respErr("no auth, please sign-in");
    }

    const user = await findUserByUuid(user_uuid);
    const checkoutCountry = resolveCheckoutCountry(
      req.headers,
      user?.country_code,
    );
    let user_email = await getUserEmail();
    if (!user_email && user) user_email = user.email;
    if (!user_email) {
      return respErr("invalid user");
    }
    const orderAttribution = resolveOrderUtmAttribution(
      req.headers.get("cookie") || "",
      user,
    );

    const stripe = new Stripe(process.env.STRIPE_PRIVATE_KEY || "", {
      httpClient: Stripe.createFetchHttpClient(),
      timeout: 20000,
      maxNetworkRetries: 1,
    });
    if (is_subscription && annualStorageReady()) {
      const { data: attempts, error } = await billingDb()
        .from(getTableName("orders"))
        .select("*")
        .eq("user_uuid", user_uuid)
        .eq("status", "created")
        .eq("payment_provider", "stripe")
        .in("interval", ["month", "year"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      for (const attempt of attempts || []) {
        let detail: any = {};
        try {
          detail = JSON.parse(attempt.order_detail || "{}");
        } catch {}
        let previous: Stripe.Checkout.Session | null = null;
        const attemptAgeMs = Number.isFinite(Date.parse(attempt.created_at))
          ? Date.now() - Date.parse(attempt.created_at)
          : Infinity;
        if (attempt.stripe_session_id) {
          try {
            previous = await stripe.checkout.sessions.retrieve(
              attempt.stripe_session_id,
            );
          } catch {
            previous = null;
          }
        } else if (detail.checkout_options && attemptAgeMs < 25 * 60 * 1000) {
          try {
            previous = await stripe.checkout.sessions.create(
              detail.checkout_options,
              { idempotencyKey: `affinitystudio:checkout:${attempt.order_no}` },
            );
            await updateOrderSession(
              attempt.order_no,
              previous.id,
              attempt.order_detail,
            );
          } catch {
            previous = null;
          }
        }
        if (previous && previous.status === "complete") {
          if (previous.payment_status === "paid")
            await handleOrderSession(previous);
          throw new Error(
            "Your checkout is processing. Please refresh Billing.",
          );
        }
        if (previous && previous.status === "open") {
          const expiresSoon =
            typeof previous.expires_at === "number" &&
            previous.expires_at * 1000 - Date.now() < 15 * 60 * 1000;
          if (
            attempt.product_id === product_id &&
            previous.url &&
            !expiresSoon &&
            attemptAgeMs < 25 * 60 * 1000
          ) {
            return respData({
              public_key: process.env.STRIPE_PUBLIC_KEY,
              order_no: attempt.order_no,
              session_id: previous.id,
              checkout_url: previous.url,
            });
          }
          try {
            await stripe.checkout.sessions.expire(previous.id);
          } catch {}
        }
        const { error: expireError } = await billingDb()
          .from(getTableName("orders"))
          .update({ status: "deleted" })
          .eq("order_no", attempt.order_no)
          .eq("status", "created");
        if (expireError) throw expireError;
      }
    }
    const order_no = getSnowId();

    const currentDate = new Date();
    const created_at = currentDate.toISOString();

    let expired_at = "";

    if (interval === "one-time") {
      // 积分包永不过期，设置为9999年
      const neverExpires = new Date("9999-12-31T23:59:59.999Z");
      expired_at = neverExpires.toISOString();
    } else {
      // 订阅计划按原逻辑处理
      const timePeriod = new Date(currentDate);
      timePeriod.setMonth(currentDate.getMonth() + (valid_months || 0));

      const timePeriodMillis = timePeriod.getTime();
      const newDate = new Date(timePeriodMillis);

      expired_at = newDate.toISOString();
    }

    const order: Order = {
      order_no: order_no,
      created_at: created_at,
      user_uuid: user_uuid,
      user_email: user_email,
      amount: amount,
      interval: interval,
      expired_at: expired_at,
      status: "created",
      credits: credits,
      currency: currency,
      product_id: product_id,
      product_name: product_name,
      valid_months: valid_months ?? undefined,
      payment_provider: "stripe",
      ...orderAttribution,
      order_detail: createCheckoutAttemptDetail(checkoutAttemptId, {
        checkout_state: "creating",
        analytics_context: analyticsContext,
      }),
    };
    await insertOrder(order);

    let options: Stripe.Checkout.SessionCreateParams = {
      ...stripeAdaptivePricing(checkoutCountry),
      line_items: [
        {
          price_data: {
            currency: currency,
            product_data: {
              name: product_name,
            },
            unit_amount: amount,
            recurring: is_subscription
              ? {
                  interval: interval,
                }
              : undefined,
          },
          quantity: 1,
        },
      ],
      allow_promotion_codes: true,
      metadata: {
        project: process.env.NEXT_PUBLIC_PROJECT_NAME || "",
        product_name: product_name,
        order_no: order_no.toString(),
        user_email: user_email,
        credits: credits,
        user_uuid: user_uuid,
        ...(product_id === "starter_yearly" &&
        annualStorageReady() &&
        annualEnabled()
          ? { billing_policy: "immediate_annual_v1" }
          : {}),
      },
      mode: is_subscription ? "subscription" : "payment",
      success_url: `${process.env.NEXT_PUBLIC_BASE_URL}/pay-success/{CHECKOUT_SESSION_ID}`,
      cancel_url: cancel_url,
    };

    if (user_email) {
      options.customer_email = user_email;
    }

    if (is_subscription) {
      options.subscription_data = {
        metadata: options.metadata,
      };
    }

    if (is_subscription && annualStorageReady()) {
      const { error } = await billingDb()
        .from(getTableName("orders"))
        .update({
          order_detail: JSON.stringify({
            checkout_attempt_id: checkoutAttemptId,
            checkout_options: options,
            analytics_context: analyticsContext,
          }),
        })
        .eq("order_no", order_no);
      if (error) throw error;
    }
    const session = await stripe.checkout.sessions.create(
      options,
      is_subscription && annualStorageReady()
        ? { idempotencyKey: `affinitystudio:checkout:${order_no}` }
        : checkoutAttemptId
          ? { idempotencyKey: `checkout_${checkoutAttemptId}` }
          : undefined,
    );

    if (!session.url) {
      throw new Error("Stripe Checkout Session URL is missing");
    }

    const order_detail =
      createCheckoutAttemptDetail(checkoutAttemptId, {
        ...options,
        checkout_state: "ready",
        analytics_context: analyticsContext,
        checkout_url: session.url,
      }) ||
      JSON.stringify({
        ...options,
        analytics_context: analyticsContext,
        checkout_url: session.url,
      });

    const stripe_session_id = session.id;
    await updateOrderSession(order_no, stripe_session_id, order_detail);

    return respData({
      public_key: process.env.STRIPE_PUBLIC_KEY,
      order_no: order_no,
      session_id: stripe_session_id,
      checkout_url: session.url,
    });
  } catch (e: any) {
    console.log("checkout failed: ", e);
    return respErr("checkout failed: " + e.message);
  }
}

// All Stripe subscription checkouts share the owner's upgrade/cancellation lock.
export async function POST(req: Request) {
  try {
    const body = await req.clone().json();
    if (
      body.annual_offer === true &&
      (!annualEnabled() || !annualStorageReady())
    )
      return respErr("Annual offers are currently unavailable.");
    const product = getPaymentProduct(String(body.product_id || ""));
    if (annualStorageReady() && product && product.interval !== "one-time") {
      if (req.headers.get("origin") !== new URL(req.url).origin)
        return respErr("invalid origin");
      const user = await getUserUuid();
      if (!user) return respErr("no auth, please sign-in");
      return await withBillingLock(`user:${user}`, () => createCheckout(req));
    }
    return createCheckout(req);
  } catch {
    return respErr(
      "A billing operation is in progress. Please refresh Billing.",
    );
  }
}
