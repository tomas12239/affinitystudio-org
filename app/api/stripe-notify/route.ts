import { reconcileAnnualSubscription } from "@/services/billing/annual-reconcile";
import { annualStorageReady } from "@/services/billing/annual-change";
import { fulfillAnnualInvoice } from "@/services/billing/annual-invoice";
export const runtime = "nodejs";

import Stripe from "stripe";

import {
  findOrderBySubId,
  updateLatestOrderSubscriptionLifecycle,
} from "@/models/order";
import { getStripeSubscriptionPeriod } from "@/lib/payment/stripe-subscription";
import { respOk } from "@/lib/resp";
import { handleOrderSession } from "@/services/order";

function isoFromUnix(value?: number | null) {
  return value ? new Date(value * 1000).toISOString() : undefined;
}

function getStripeLifecycleStatus(
  subscription: Stripe.Subscription,
  deleted: boolean,
) {
  if (deleted || subscription.status === "canceled") return "cancelled" as const;
  if (subscription.cancel_at_period_end) return "cancel_scheduled" as const;
  if (["active", "trialing"].includes(subscription.status)) return "active" as const;
  if (
    ["past_due", "unpaid", "incomplete", "incomplete_expired"].includes(
      subscription.status,
    )
  ) {
    return "past_due" as const;
  }
  if (subscription.status === "paused") return "suspended" as const;
  return "unknown" as const;
}

async function handleSubscriptionLifecycle(
  event: Stripe.Event,
  subscription: Stripe.Subscription,
  deleted = false,
) {
  const order = await findOrderBySubId(subscription.id);
  if (!order) {
    const expectedProject = process.env.NEXT_PUBLIC_PROJECT_NAME;
    if (expectedProject && subscription.metadata?.project === expectedProject) {
      throw new Error(`subscription order not linked yet: ${subscription.id}`);
    }
    console.log("stripe subscription event ignored: no local order", {
      eventId: event.id,
      subscriptionId: subscription.id,
    });
    return;
  }

  const status = getStripeLifecycleStatus(subscription, deleted);
  const cancellationObserved =
    status === "cancel_scheduled" || status === "cancelled";
  const cancellationRequestedAt =
    order.cancellation_requested_at ||
    (cancellationObserved
      ? isoFromUnix(subscription.canceled_at || event.created)
      : undefined);
  const providerReason =
    subscription.cancellation_details?.feedback || undefined;
  const { currentPeriodStart, currentPeriodEnd } =
    getStripeSubscriptionPeriod(subscription);

  await updateLatestOrderSubscriptionLifecycle(subscription.id, {
    subscription_status: status,
    cancel_at_period_end: status === "cancel_scheduled",
    provider_event_id: event.id,
    sub_period_start: currentPeriodStart || undefined,
    sub_period_end: currentPeriodEnd,
    expired_at: currentPeriodEnd
      ? new Date((currentPeriodEnd + 24 * 60 * 60) * 1000).toISOString()
      : order.expired_at,
    ...(cancellationObserved
      ? {
          cancellation_reason:
            order.cancellation_reason || providerReason || "provider_cancelled",
          cancellation_source: order.cancellation_source || "stripe",
          cancellation_requested_at: cancellationRequestedAt,
        }
      : {}),
    ...(status === "cancelled"
      ? {
          cancelled_at:
            isoFromUnix(subscription.ended_at || subscription.canceled_at) ||
            new Date(event.created * 1000).toISOString(),
        }
      : {}),
  });
}

export async function POST(req: Request) {
  try {
    const stripePrivateKey = process.env.STRIPE_PRIVATE_KEY;
    const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!stripePrivateKey || !stripeWebhookSecret) {
      throw new Error("invalid stripe config");
    }

    const stripe = new Stripe(stripePrivateKey, {
      httpClient: Stripe.createFetchHttpClient(),
    });
    const signature = req.headers.get("stripe-signature");
    const body = await req.text();
    if (!signature || !body) throw new Error("invalid notify data");

    const event = await stripe.webhooks.constructEventAsync(
      body,
      signature,
      stripeWebhookSecret,
    );
    console.log("stripe notify event", { id: event.id, type: event.type });

    const isLiveKey =
      stripePrivateKey.startsWith("sk_live_") ||
      stripePrivateKey.startsWith("rk_live_");
    if (event.livemode !== isLiveKey) return respOk();

    switch (event.type) {
      case "invoice.paid":
        if (annualStorageReady())
          await fulfillAnnualInvoice(stripe, event.data.object, event.id);
        break;
      case "checkout.session.completed":
        await handleOrderSession(event.data.object, event.id);
        break;
      case "invoice.payment_failed": {
        const invoice = event.data.object;
        const subId =
          typeof invoice.subscription === "string"
            ? invoice.subscription
            : invoice.subscription?.id;
        if (annualStorageReady() && subId)
          await reconcileAnnualSubscription(subId);
        break;
      }
      case "customer.subscription.pending_update_applied":
      case "customer.subscription.pending_update_expired":
      case "customer.subscription.updated":
        await handleSubscriptionLifecycle(event, event.data.object);
        if (annualStorageReady())
          await reconcileAnnualSubscription(event.data.object.id);
        break;
      case "customer.subscription.deleted":
        await handleSubscriptionLifecycle(event, event.data.object, true);
        break;
      default:
        console.log("stripe event not handled", event.type);
    }

    return respOk();
  } catch (error: any) {
    console.error("stripe notify failed", error);
    return Response.json(
      { error: `handle stripe notify failed: ${error.message}` },
      { status: 500 },
    );
  }
}
