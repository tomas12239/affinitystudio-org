import { withAnnualAwareAction } from "@/services/billing/annual-existing-actions";
import Stripe from "stripe";

import { findCreditByTransNo, insertCredit } from "@/models/credit";
import { updateLatestOrderSubscriptionLifecycle } from "@/models/order";
import {
  getRetentionTransactionNo,
  getSubscriptionForUser,
  isLocalSubscriptionFixture,
  STRIPE_RETENTION_DISCOUNT_PERCENT,
} from "@/services/subscription";
import { getUserEmail, getUserUuid } from "@/services/user";
import { getOneYearLaterTimestr, getIsoTimestr } from "@/lib/time";
import type { CancellationReason } from "@/types/subscription";

export const runtime = "nodejs";

const VALID_REASONS = new Set<CancellationReason>([
  "too_expensive",
  "unused",
  "missing_features",
  "technical_issues",
  "other",
]);

async function handlePost(req: Request) {
  try {
    const userUuid = await getUserUuid();
    const userEmail = await getUserEmail();
    if (!userUuid) {
      return Response.json({ error: "Authentication required" }, { status: 401 });
    }

    const body = await req.json();
    const subscriptionId = String(body?.subscriptionId || "");
    const reason = body?.reason as CancellationReason;
    if (!subscriptionId || !VALID_REASONS.has(reason)) {
      return Response.json({ error: "Invalid retention request" }, { status: 400 });
    }

    const subscription = await getSubscriptionForUser({
      userUuid,
      userEmail,
      subscriptionId,
    });
    if (
      !subscription ||
      subscription.subscriptionId !== subscriptionId ||
      !subscription.canCancel
    ) {
      return Response.json({ error: "Subscription not eligible" }, { status: 409 });
    }

    const transNo = getRetentionTransactionNo(subscriptionId);
    const existingCredit = await findCreditByTransNo(transNo);
    if (existingCredit) {
      const offerType =
        existingCredit.trans_type === "subscription_retention_discount"
          ? "next_renewal_discount"
          : "bonus_credits";
      await updateLatestOrderSubscriptionLifecycle(subscriptionId, {
        subscription_status: "active",
        cancel_at_period_end: false,
        retention_offer:
          offerType === "next_renewal_discount"
            ? "next_renewal_20_percent_off"
            : "bonus_credits",
        retention_claimed_at: existingCredit.created_at,
      });
      return Response.json({
        ok: true,
        alreadyClaimed: true,
        offerType,
        value: subscription.retentionOfferValue,
      });
    }

    if (subscription.retentionOfferType === "next_renewal_discount") {
      const claimedAt = getIsoTimestr();
      if (!isLocalSubscriptionFixture(subscriptionId)) {
        const stripeKey = process.env.STRIPE_PRIVATE_KEY;
        if (!stripeKey) throw new Error("Stripe is not configured");

        const stripe = new Stripe(stripeKey, {
        httpClient: Stripe.createFetchHttpClient(),
      });
        const currentSubscription = await stripe.subscriptions.retrieve(
          subscriptionId,
        );
        const alreadyHasRetentionOffer = Boolean(
          currentSubscription.metadata.retention_offer_claimed_at,
        );
        const hasExistingDiscount = Boolean(
          currentSubscription.discount ||
            currentSubscription.discounts.length > 0,
        );

        if (hasExistingDiscount && !alreadyHasRetentionOffer) {
          return Response.json(
            { error: "This subscription already has an active discount" },
            { status: 409 },
          );
        }

        if (!alreadyHasRetentionOffer) {
          const couponId =
            process.env.STRIPE_RETENTION_COUPON_ID ||
            "subscription_retention_20_once";
          await stripe.subscriptions.update(subscriptionId, {
            cancel_at_period_end: false,
            discounts: [{ coupon: couponId }],
            metadata: {
              retention_offer: "next_renewal_20_percent_once",
              retention_offer_claimed_at: claimedAt,
              retention_offer_reason: reason,
            },
          });
        }
      }

      try {
        await insertCredit({
          trans_no: transNo,
          created_at: claimedAt,
          user_uuid: userUuid,
          trans_type: "subscription_retention_discount",
          credits: 0,
          order_no: transNo,
          expired_at:
            subscription.currentPeriodEnd || getOneYearLaterTimestr(),
        });
      } catch (error: any) {
        if (error?.code !== "23505") {
          console.warn("retention discount marker insert failed", error);
        }
      }

      await updateLatestOrderSubscriptionLifecycle(subscriptionId, {
        subscription_status: "active",
        cancel_at_period_end: false,
        retention_offer: "next_renewal_20_percent_off",
        retention_claimed_at: claimedAt,
      });

      return Response.json({
        ok: true,
        alreadyClaimed: false,
        offerType: "next_renewal_discount",
        value: STRIPE_RETENTION_DISCOUNT_PERCENT,
      });
    }

    const claimedAt = getIsoTimestr();
    try {
      await insertCredit({
        trans_no: transNo,
        created_at: claimedAt,
        user_uuid: userUuid,
        trans_type: "subscription_retention",
        credits: subscription.retentionOfferValue,
        order_no: transNo,
        expired_at:
          subscription.currentPeriodEnd || getOneYearLaterTimestr(),
      });
    } catch (error: any) {
      if (error?.code !== "23505") throw error;
    }

    await updateLatestOrderSubscriptionLifecycle(subscriptionId, {
      subscription_status: "active",
      cancel_at_period_end: false,
      retention_offer: "bonus_credits",
      retention_claimed_at: claimedAt,
    });

    return Response.json({
      ok: true,
      alreadyClaimed: false,
      offerType: "bonus_credits",
      value: subscription.retentionOfferValue,
    });
  } catch (error) {
    console.error("retain subscription failed", error);
    return Response.json(
      { error: "Unable to add retention credits" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  return withAnnualAwareAction(req, "retain", () => handlePost(req));
}
