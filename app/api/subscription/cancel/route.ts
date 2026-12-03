import { withAnnualAwareAction } from "@/services/billing/annual-existing-actions";
import Stripe from "stripe";

import { cancelPayPalSubscription } from "@/lib/payment/paypal";
import { getDodoClient } from "@/lib/payment/dodo";
import { cancelWaffoSubscription } from "@/lib/payment/waffo";
import { getStripeSubscriptionPeriod } from "@/lib/payment/stripe-subscription";
import {
  updateLatestOrderSubscriptionLifecycle,
  updateOrderPayPalStatusBySubId,
} from "@/models/order";
import {
  getSubscriptionForUser,
  isLocalSubscriptionFixture,
} from "@/services/subscription";
import { getUserEmail, getUserUuid } from "@/services/user";
import type { CancellationReason } from "@/types/subscription";

export const runtime = "nodejs";

const REASON_LABELS: Record<CancellationReason, string> = {
  too_expensive: "The subscription costs too much",
  unused: "The subscription is not used enough",
  missing_features: "Required features are missing",
  technical_issues: "The customer experienced technical issues",
  other: "The customer selected another reason",
};

const STRIPE_FEEDBACK: Record<
  CancellationReason,
  Stripe.SubscriptionUpdateParams.CancellationDetails.Feedback
> = {
  too_expensive: "too_expensive",
  unused: "unused",
  missing_features: "missing_features",
  technical_issues: "low_quality",
  other: "other",
};

function isCancellationReason(value: unknown): value is CancellationReason {
  return typeof value === "string" && value in REASON_LABELS;
}

async function handlePost(req: Request) {
  try {
    const userUuid = await getUserUuid();
    const userEmail = await getUserEmail();
    if (!userUuid) {
      return Response.json({ error: "Authentication required" }, { status: 401 });
    }

    const body = await req.json();
    const subscriptionId = String(body?.subscriptionId || "");
    const reason = body?.reason;
    if (!subscriptionId || !isCancellationReason(reason)) {
      return Response.json({ error: "Invalid cancellation request" }, { status: 400 });
    }

    const subscription = await getSubscriptionForUser({
      userUuid,
      userEmail,
      subscriptionId,
    });
    if (!subscription || subscription.subscriptionId !== subscriptionId) {
      return Response.json({ error: "Subscription not found" }, { status: 404 });
    }

    if (subscription.cancelAtPeriodEnd) {
      await updateLatestOrderSubscriptionLifecycle(subscriptionId, {
        subscription_status: "cancel_scheduled",
        cancel_at_period_end: true,
        cancellation_reason: reason,
        cancellation_source: "website",
        cancellation_requested_at: new Date().toISOString(),
      });
      return Response.json({
        ok: true,
        currentPeriodEnd: subscription.currentPeriodEnd,
      });
    }

    if (!subscription.canCancel) {
      return Response.json(
        { error: "This subscription cannot be cancelled online" },
        { status: 409 },
      );
    }

    if (isLocalSubscriptionFixture(subscriptionId)) {
      const requestedAt = new Date().toISOString();
      await updateOrderPayPalStatusBySubId(subscriptionId, "CANCELLED");
      await updateLatestOrderSubscriptionLifecycle(subscriptionId, {
        subscription_status: "cancel_scheduled",
        cancel_at_period_end: true,
        cancellation_reason: reason,
        cancellation_source: "website",
        cancellation_requested_at: requestedAt,
      });
      return Response.json({
        ok: true,
        currentPeriodEnd: subscription.currentPeriodEnd,
      });
    }

    if (subscription.provider === "stripe") {
      const stripeKey = process.env.STRIPE_PRIVATE_KEY;
      if (!stripeKey) throw new Error("Stripe is not configured");

      const stripe = new Stripe(stripeKey, {
        httpClient: Stripe.createFetchHttpClient(),
      });
      const updated = await stripe.subscriptions.update(subscriptionId, {
        cancel_at_period_end: true,
        cancellation_details: {
          feedback: STRIPE_FEEDBACK[reason],
          comment: REASON_LABELS[reason],
        },
      });

      await updateLatestOrderSubscriptionLifecycle(subscriptionId, {
        subscription_status: "cancel_scheduled",
        cancel_at_period_end: true,
        cancellation_reason: reason,
        cancellation_source: "website",
        cancellation_requested_at: new Date().toISOString(),
      });

      const { currentPeriodEnd } = getStripeSubscriptionPeriod(updated);

      return Response.json({
        ok: true,
        currentPeriodEnd: currentPeriodEnd
          ? new Date(currentPeriodEnd * 1000).toISOString()
          : subscription.currentPeriodEnd,
      });
    }

    if (subscription.provider === "dodo") {
      const requestedAt = new Date().toISOString();
      await getDodoClient().subscriptions.update(subscriptionId, {
        cancel_at_next_billing_date: true,
      });
      await updateLatestOrderSubscriptionLifecycle(subscriptionId, {
        subscription_status: "cancel_scheduled",
        cancel_at_period_end: true,
        cancellation_reason: reason,
        cancellation_source: "website",
        cancellation_requested_at: requestedAt,
      });
      return Response.json({
        ok: true,
        currentPeriodEnd: subscription.currentPeriodEnd,
      });
    }

    if (subscription.provider === "waffo") {
      const requestedAt = new Date().toISOString();
      const result = await cancelWaffoSubscription(subscriptionId);
      await updateLatestOrderSubscriptionLifecycle(subscriptionId, {
        subscription_status: result.status === "canceled" ? "cancelled" : "cancel_scheduled",
        cancel_at_period_end: result.status !== "canceled",
        cancellation_reason: reason,
        cancellation_source: "website",
        cancellation_requested_at: requestedAt,
        ...(result.status === "canceled" ? { cancelled_at: requestedAt } : {}),
      });
      return Response.json({
        ok: true,
        currentPeriodEnd: subscription.currentPeriodEnd,
      });
    }

    const requestedAt = new Date().toISOString();
    await cancelPayPalSubscription(subscriptionId, REASON_LABELS[reason]);
    await updateOrderPayPalStatusBySubId(subscriptionId, "CANCELLED");
    await updateLatestOrderSubscriptionLifecycle(subscriptionId, {
      subscription_status: "cancelled",
      cancel_at_period_end: false,
      cancellation_reason: reason,
      cancellation_source: "website",
      cancellation_requested_at: requestedAt,
      cancelled_at: requestedAt,
    });

    return Response.json({
      ok: true,
      currentPeriodEnd: subscription.currentPeriodEnd,
    });
  } catch (error) {
    console.error("cancel subscription failed", error);
    return Response.json(
      { error: "Unable to cancel the subscription" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  return withAnnualAwareAction(req, "cancel", () => handlePost(req));
}
