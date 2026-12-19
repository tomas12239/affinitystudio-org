import { annualStorageReady } from "@/services/billing/annual-change";
import { billingDb } from "@/services/billing/annual-store";
import { getTableName } from "@/models/db";
import Stripe from "stripe";

import { getPayPalSubscription } from "@/lib/payment/paypal";
import { getDodoClient } from "@/lib/payment/dodo";
import { getStripeSubscriptionPeriod } from "@/lib/payment/stripe-subscription";
import { findCreditByTransNo } from "@/models/credit";
import {
  getOrdersByPaidEmail,
  getOrdersByUserUuid,
} from "@/models/order";
import type { Order } from "@/types/order";
import type {
  SubscriptionProvider,
  SubscriptionSummary,
} from "@/types/subscription";

const ACTIVE_STRIPE_STATUSES = new Set([
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "paused",
]);

const ACTIVE_PAYPAL_STATUSES = new Set([
  "ACTIVE",
  "APPROVED",
  "SUSPENDED",
]);

const ACTIVE_DODO_STATUSES = new Set(["active", "on_hold", "paused"]);

export const STRIPE_RETENTION_DISCOUNT_PERCENT = 20;

function isRecurringOrder(order: Order) {
  return order.interval === "month" || order.interval === "year";
}

function readJson(value?: string) {
  if (!value) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function stringId(value: unknown) {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "id" in value) {
    const id = (value as { id?: unknown }).id;
    return typeof id === "string" ? id : "";
  }
  return "";
}

function getSubscriptionId(order: Order) {
  if (order.sub_id) return order.sub_id;

  const paidDetail = readJson(order.paid_detail);
  const orderDetail = readJson(order.order_detail);
  return (
    stringId(paidDetail?.subscription) ||
    stringId(orderDetail?.subscription) ||
    stringId(orderDetail?.subscription_id)
  );
}

function getProvider(order: Order): SubscriptionProvider {
  if (order.payment_provider === "paypal") return "paypal";
  if (order.payment_provider === "dodo") return "dodo";
  if (order.payment_provider === "anyway") return "anyway";
  if (order.payment_provider === "waffo") return "waffo";
  if (order.payment_provider === "whop") return "whop";
  return "stripe";
}

function getRetentionBonusCredits(credits: number) {
  const percent = Number(
    process.env.SUBSCRIPTION_RETENTION_BONUS_PERCENT || "10",
  );
  const minimum = Number(
    process.env.SUBSCRIPTION_RETENTION_BONUS_MIN_CREDITS || "50",
  );
  const maximum = Number(
    process.env.SUBSCRIPTION_RETENTION_BONUS_MAX_CREDITS || "500",
  );
  const safePercent = Number.isFinite(percent) && percent > 0 ? percent : 10;
  const safeMinimum = Number.isFinite(minimum) && minimum >= 0 ? minimum : 50;
  const safeMaximum =
    Number.isFinite(maximum) && maximum >= safeMinimum ? maximum : 500;

  return Math.min(
    safeMaximum,
    Math.max(safeMinimum, Math.round((credits * safePercent) / 100)),
  );
}

export function getRetentionTransactionNo(subscriptionId: string) {
  return `retention_${subscriptionId}`;
}

export function isLocalSubscriptionFixture(subscriptionId: string) {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.ENABLE_LOCAL_SUBSCRIPTION_TEST_FIXTURES === "true" &&
    subscriptionId.startsWith("local_test_")
  );
}

async function getUserRecurringOrders(userUuid: string, userEmail: string) {
  const userOrders = (await getOrdersByUserUuid(userUuid)) || [];
  const recurringUserOrders = userOrders.filter(isRecurringOrder);
  if (recurringUserOrders.length > 0 || !userEmail) {
    return recurringUserOrders;
  }

  const emailOrders = (await getOrdersByPaidEmail(userEmail)) || [];
  return emailOrders.filter(isRecurringOrder);
}

async function retrieveStripeSubscription(order: Order, subscriptionId: string) {
  const stripeKey = process.env.STRIPE_PRIVATE_KEY;
  if (!stripeKey) throw new Error("Stripe is not configured");

  const stripe = new Stripe(stripeKey, {
        httpClient: Stripe.createFetchHttpClient(),
      });
  let resolvedId = subscriptionId;

  if (!resolvedId && order.stripe_session_id) {
    const session = await stripe.checkout.sessions.retrieve(
      order.stripe_session_id,
    );
    resolvedId = stringId(session.subscription);
  }

  if (!resolvedId) throw new Error("Stripe subscription is not linked");
  return stripe.subscriptions.retrieve(resolvedId);
}

function toIsoFromUnix(value?: number | null) {
  return value ? new Date(value * 1000).toISOString() : null;
}

async function buildStripeSummary(
  order: Order,
  subscriptionId: string,
): Promise<SubscriptionSummary> {
  const subscription = await retrieveStripeSubscription(order, subscriptionId);
  if (annualStorageReady()) {
    const {data: receipts, error} = await billingDb().from(getTableName("annual_invoice_receipts"))
      .select("order_no").eq("subscription_id",subscription.id).order("period_end",{ascending:false}).limit(1);
    if(error) throw error;
    if(receipts?.[0]) {
      const {data: paidOrder,error: orderError}=await billingDb().from(getTableName("orders")).select("*").eq("order_no",receipts[0].order_no).single();
      if(orderError) throw orderError;
      order=paidOrder;
    }
  }

  const claim = await findCreditByTransNo(
    getRetentionTransactionNo(subscription.id),
  );
  const discountClaimed = Boolean(
    subscription.metadata.retention_offer_claimed_at ||
      (order.retention_offer === "next_renewal_20_percent_off" &&
        order.retention_claimed_at) ||
      claim?.trans_type === "subscription_retention_discount",
  );
  const creditClaimed = Boolean(
    (order.retention_offer === "bonus_credits" &&
      order.retention_claimed_at) ||
      claim?.trans_type === "subscription_retention",
  );
  const hasExistingDiscount = Boolean(
    subscription.discount || subscription.discounts.length > 0,
  );
  const retentionOfferType =
    discountClaimed || (!creditClaimed && !hasExistingDiscount)
      ? "next_renewal_discount"
      : "bonus_credits";
  const { currentPeriodEnd: stripePeriodEnd } =
    getStripeSubscriptionPeriod(subscription);
  const currentPeriodEnd = stripePeriodEnd || order.sub_period_end;
  const cancelScheduled = Boolean(subscription.cancel_at_period_end);

  return {
    subscriptionId: subscription.id,
    provider: "stripe",
    planName: order.product_name || "AffinityStudio plan",
    amount: order.amount,
    currency: order.currency || "usd",
    interval: order.interval,
    creditsPerCycle: order.credits,
    status: cancelScheduled ? "pending_cancel" : subscription.status,
    currentPeriodEnd: toIsoFromUnix(currentPeriodEnd),
    cancelAtPeriodEnd: cancelScheduled,
    canCancel:
      ACTIVE_STRIPE_STATUSES.has(subscription.status) && !cancelScheduled,
    retentionOfferType,
    retentionOfferValue:
      retentionOfferType === "next_renewal_discount"
        ? STRIPE_RETENTION_DISCOUNT_PERCENT
        : getRetentionBonusCredits(order.credits),
    retentionOfferClaimed: Boolean(discountClaimed || creditClaimed),
  };
}

async function buildPayPalSummary(
  order: Order,
  subscriptionId: string,
): Promise<SubscriptionSummary> {
  if (!subscriptionId) throw new Error("PayPal subscription is not linked");
  const subscription = await getPayPalSubscription(subscriptionId);
  const providerStatus = String(subscription.status || "").toUpperCase();
  const cancelled = providerStatus === "CANCELLED";
  const claim = await findCreditByTransNo(
    getRetentionTransactionNo(subscriptionId),
  );
  const periodEnd =
    subscription.billing_info?.next_billing_time || order.expired_at || null;

  return {
    subscriptionId,
    provider: "paypal",
    planName: order.product_name || "AffinityStudio plan",
    amount: order.amount,
    currency: order.currency || "usd",
    interval: order.interval,
    creditsPerCycle: order.credits,
    status: cancelled
      ? "cancelled"
      : providerStatus === "SUSPENDED"
        ? "suspended"
        : providerStatus.toLowerCase() || "unknown",
    currentPeriodEnd: periodEnd ? new Date(periodEnd).toISOString() : null,
    cancelAtPeriodEnd: cancelled,
    canCancel: ACTIVE_PAYPAL_STATUSES.has(providerStatus),
    retentionOfferType: "bonus_credits",
    retentionOfferValue: getRetentionBonusCredits(order.credits),
    retentionOfferClaimed: Boolean(claim || order.retention_claimed_at),
  };
}

async function buildDodoSummary(
  order: Order,
  subscriptionId: string,
): Promise<SubscriptionSummary> {
  if (!subscriptionId) throw new Error("Dodo subscription is not linked");
  const subscription = (await getDodoClient().subscriptions.retrieve(
    subscriptionId,
  )) as {
    status: string;
    cancel_at_next_billing_date: boolean;
    next_billing_date?: string | null;
  };
  const providerStatus = String(subscription.status || "unknown");
  const cancelled =
    providerStatus === "cancelled" || providerStatus === "expired";
  const claim = await findCreditByTransNo(
    getRetentionTransactionNo(subscriptionId),
  );
  const cancelScheduled = Boolean(subscription.cancel_at_next_billing_date);

  return {
    subscriptionId,
    provider: "dodo",
    planName: order.product_name || "AffinityStudio plan",
    amount: order.amount,
    currency: order.currency || "usd",
    interval: order.interval,
    creditsPerCycle: order.credits,
    status: cancelScheduled ? "pending_cancel" : providerStatus,
    currentPeriodEnd: subscription.next_billing_date
      ? new Date(subscription.next_billing_date).toISOString()
      : order.expired_at || null,
    cancelAtPeriodEnd: cancelScheduled,
    canCancel:
      ACTIVE_DODO_STATUSES.has(providerStatus) &&
      !cancelScheduled &&
      !cancelled,
    retentionOfferType: "bonus_credits",
    retentionOfferValue: getRetentionBonusCredits(order.credits),
    retentionOfferClaimed: Boolean(claim || order.retention_claimed_at),
  };
}

async function buildLocalFallback(
  order: Order,
  subscriptionId: string,
): Promise<SubscriptionSummary> {
  const provider = getProvider(order);
  const localFixture = isLocalSubscriptionFixture(subscriptionId);
  const legacyProviderStatus =
    provider === "paypal" || localFixture
      ? order.paypal_status?.toUpperCase()
      : "UNKNOWN";
  const lifecycleStatus = order.subscription_status || "unknown";
  const cancelScheduled = Boolean(order.cancel_at_period_end);
  const cancelled =
    lifecycleStatus === "cancelled" || legacyProviderStatus === "CANCELLED";
  const claim = subscriptionId
    ? await findCreditByTransNo(getRetentionTransactionNo(subscriptionId))
    : undefined;
  const retentionOfferType =
    provider === "stripe" &&
    claim?.trans_type !== "subscription_retention"
      ? "next_renewal_discount"
      : "bonus_credits";

  return {
    subscriptionId,
    provider,
    planName: order.product_name || "AffinityStudio plan",
    amount: order.amount,
    currency: order.currency || "usd",
    interval: order.interval,
    creditsPerCycle: order.credits,
    status: cancelScheduled
      ? "pending_cancel"
      : cancelled
        ? "cancelled"
        : lifecycleStatus === "active" || legacyProviderStatus === "ACTIVE"
          ? "active"
          : lifecycleStatus,
    currentPeriodEnd: order.sub_period_end
      ? toIsoFromUnix(order.sub_period_end)
      : order.expired_at || null,
    cancelAtPeriodEnd: cancelScheduled,
    canCancel:
      localFixture &&
      !cancelScheduled &&
      !cancelled &&
      (lifecycleStatus === "active" || legacyProviderStatus === "ACTIVE"),
    retentionOfferType,
    retentionOfferValue:
      retentionOfferType === "next_renewal_discount"
        ? STRIPE_RETENTION_DISCOUNT_PERCENT
        : getRetentionBonusCredits(order.credits),
    retentionOfferClaimed: Boolean(claim || order.retention_claimed_at),
  };
}

export async function getSubscriptionForUser({
  userUuid,
  userEmail,
  subscriptionId,
}: {
  userUuid: string;
  userEmail: string;
  subscriptionId?: string;
}): Promise<SubscriptionSummary | null> {
  const orders = await getUserRecurringOrders(userUuid, userEmail);
  const candidates = subscriptionId
    ? orders.filter((order) => getSubscriptionId(order) === subscriptionId)
    : orders;

  for (const order of candidates) {
    const provider = getProvider(order);
    const resolvedId = getSubscriptionId(order);

    if (isLocalSubscriptionFixture(resolvedId)) {
      return buildLocalFallback(order, resolvedId);
    }

    if (provider === "anyway" || provider === "whop" || provider === "waffo") {
      return buildLocalFallback(order, resolvedId);
    }

    try {
      const summary =
        provider === "paypal"
          ? await buildPayPalSummary(order, resolvedId)
          : provider === "dodo"
            ? await buildDodoSummary(order, resolvedId)
          : await buildStripeSummary(order, resolvedId);

      if (subscriptionId || summary.canCancel || summary.cancelAtPeriodEnd) {
        return summary;
      }
    } catch (error) {
      console.warn("subscription lookup failed", {
        provider,
        orderNo: order.order_no,
        message: error instanceof Error ? error.message : "unknown error",
      });
      if (subscriptionId) return buildLocalFallback(order, resolvedId);
    }
  }

  if (!subscriptionId && candidates[0]) {
    const order = candidates[0];
    return buildLocalFallback(order, getSubscriptionId(order));
  }

  return null;
}
