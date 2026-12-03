export const runtime = "nodejs";

import {
  assertDodoBusiness,
  getDodoClient,
  getDodoProjectSlug,
} from "@/lib/payment/dodo";
import {
  findOrderByDodoPaymentId,
  updateLatestOrderSubscriptionLifecycle,
  updateOrderDodoPayment,
  updateOrderDodoStatusByOrderNo,
} from "@/models/order";
import { updateAffiliateForOrder } from "@/services/affiliate";
import { updateCreditForOrder } from "@/services/credit";
import { resolveDodoEventOwnership } from "@/services/payment-event-ownership";
import {
  fulfillDodoSubscriptionRenewal,
  recordDodoSubscriptionInitialPayment,
} from "@/services/subscription-renewal";
import type { Order } from "@/types/order";

type Metadata = Record<string, string | number | boolean>;

type DodoPayment = {
  payment_id: string;
  status?: string | null;
  total_amount: number;
  currency: string;
  created_at: string;
  updated_at?: string | null;
  subscription_id?: string | null;
  checkout_session_id?: string | null;
  customer: { email?: string | null };
  metadata: Metadata;
  product_cart?: Array<{ product_id: string; quantity: number }> | null;
};

type DodoSubscription = {
  subscription_id: string;
  product_id: string;
  status: string;
  cancel_at_next_billing_date: boolean;
  previous_billing_date: string;
  next_billing_date: string;
  cancelled_at?: string | null;
  cancellation_comment?: string | null;
  metadata: Metadata;
};

function metadataString(metadata: Metadata | undefined, key: string) {
  const value = metadata?.[key];
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function unixSeconds(value?: string | null) {
  if (!value) return undefined;
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds)
    ? Math.floor(milliseconds / 1000)
    : undefined;
}

function addDay(value: string) {
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) {
    throw new Error("Dodo billing date is invalid");
  }
  return new Date(milliseconds + 24 * 60 * 60 * 1000).toISOString();
}

function getExpectedProductId(order: Order) {
  try {
    const detail = JSON.parse(order.order_detail || "{}");
    return typeof detail.dodo_product_id === "string"
      ? detail.dodo_product_id
      : undefined;
  } catch {
    return undefined;
  }
}

function assertPaymentMatchesOrder(payment: DodoPayment, order: Order) {
  const project = metadataString(payment.metadata, "project");
  const orderNo = metadataString(payment.metadata, "order_no");
  if (project && project !== getDodoProjectSlug()) {
    throw new Error("Dodo payment project metadata mismatch");
  }
  if (orderNo && orderNo !== order.order_no) {
    throw new Error("Dodo payment order metadata mismatch");
  }
  if (payment.currency.toLowerCase() !== order.currency.toLowerCase()) {
    throw new Error("Dodo payment currency mismatch");
  }
  const expectedProductId = getExpectedProductId(order);
  const receivedIds = payment.product_cart?.map((item) => item.product_id) || [];
  if (
    expectedProductId &&
    receivedIds.length > 0 &&
    !receivedIds.includes(expectedProductId)
  ) {
    throw new Error("Dodo payment product mismatch");
  }
}

function lifecycleStatus(subscription: DodoSubscription) {
  if (
    subscription.cancel_at_next_billing_date &&
    subscription.status === "active"
  ) {
    return "cancel_scheduled" as const;
  }
  switch (subscription.status) {
    case "active":
      return "active" as const;
    case "on_hold":
    case "failed":
      return "past_due" as const;
    case "paused":
      return "suspended" as const;
    case "cancelled":
      return "cancelled" as const;
    case "expired":
      return "expired" as const;
    default:
      return "unknown" as const;
  }
}

async function resolveOwnedPayment(payment: DodoPayment) {
  const ownership = await resolveDodoEventOwnership({
    subscriptionId: payment.subscription_id,
    orderNo: metadataString(payment.metadata, "order_no"),
    project: metadataString(payment.metadata, "project"),
  });
  if (ownership.result === "unrelated") return undefined;
  if (ownership.result === "owned_but_missing") {
    throw new Error(ownership.reason);
  }
  assertPaymentMatchesOrder(payment, ownership.order);
  return ownership.order;
}

async function handlePaymentSucceeded(
  payment: DodoPayment,
  eventId: string,
  eventType: string,
) {
  if (payment.status && payment.status !== "succeeded") {
    throw new Error(`Dodo payment is not succeeded: ${payment.status}`);
  }
  const order = await resolveOwnedPayment(payment);
  if (!order) return;
  const paidAt =
    payment.updated_at || payment.created_at || new Date().toISOString();

  if (!payment.subscription_id) {
    if (order.interval !== "one-time") {
      throw new Error("Dodo one-time payment maps to a subscription order");
    }
    if (
      order.provider_transaction_id &&
      order.provider_transaction_id !== payment.payment_id
    ) {
      throw new Error("Dodo order already belongs to another payment");
    }
    await updateOrderDodoPayment({
      orderNo: order.order_no,
      paymentId: payment.payment_id,
      status: "succeeded",
      paidAt,
      paidEmail: payment.customer?.email || order.user_email,
      paidDetail: JSON.stringify(payment),
      providerEventId: eventId,
    });
    if (order.credits > 0) await updateCreditForOrder(order);
    await updateAffiliateForOrder(order);
    return;
  }

  if (order.interval === "one-time") {
    throw new Error("Dodo subscription payment maps to a one-time order");
  }
  const subscription = (await getDodoClient().subscriptions.retrieve(
    payment.subscription_id,
  )) as DodoSubscription;
  const expectedProductId = getExpectedProductId(order);
  if (expectedProductId && subscription.product_id !== expectedProductId) {
    throw new Error("Dodo subscription product mismatch");
  }

  const periodStart = unixSeconds(subscription.previous_billing_date);
  const periodEnd = unixSeconds(subscription.next_billing_date);
  if (!periodEnd) throw new Error("Dodo subscription period is missing");

  const rpcPayment = {
    eventId,
    eventType,
    transactionId: payment.payment_id,
    subscriptionId: payment.subscription_id,
    anchorOrderNo: order.order_no,
    amountPaid: order.amount,
    currency: order.currency,
    paidAt,
    periodStart,
    periodEnd,
    expiredAt: addDay(subscription.next_billing_date),
    paidDetail: JSON.stringify(payment),
  };
  const initial =
    !order.provider_transaction_id ||
    order.provider_transaction_id === payment.payment_id;
  const fulfillment = initial
    ? await recordDodoSubscriptionInitialPayment(rpcPayment)
    : await fulfillDodoSubscriptionRenewal(rpcPayment);
  if (initial && fulfillment.result === "created") {
    await updateAffiliateForOrder(order);
  }
}

async function handleSubscriptionLifecycle(
  subscription: DodoSubscription,
  eventId: string,
) {
  const ownership = await resolveDodoEventOwnership({
    subscriptionId: subscription.subscription_id,
    orderNo: metadataString(subscription.metadata, "order_no"),
    project: metadataString(subscription.metadata, "project"),
  });
  if (ownership.result === "unrelated") return;
  if (ownership.result === "owned_but_missing") {
    throw new Error(ownership.reason);
  }

  const expectedProductId = getExpectedProductId(ownership.order);
  if (expectedProductId && subscription.product_id !== expectedProductId) {
    throw new Error("Dodo subscription lifecycle product mismatch");
  }
  const status = lifecycleStatus(subscription);
  const cancelled = status === "cancelled" || status === "expired";
  await updateLatestOrderSubscriptionLifecycle(subscription.subscription_id, {
    subscription_status: status,
    cancel_at_period_end: subscription.cancel_at_next_billing_date,
    provider_event_id: eventId,
    sub_period_start: unixSeconds(subscription.previous_billing_date),
    sub_period_end: unixSeconds(subscription.next_billing_date),
    expired_at: subscription.next_billing_date
      ? addDay(subscription.next_billing_date)
      : ownership.order.expired_at,
    ...(cancelled
      ? {
          cancellation_reason:
            ownership.order.cancellation_reason ||
            subscription.cancellation_comment ||
            "provider_cancelled",
          cancellation_source: ownership.order.cancellation_source || "dodo",
          cancellation_requested_at:
            ownership.order.cancellation_requested_at ||
            subscription.cancelled_at ||
            new Date().toISOString(),
          cancelled_at: subscription.cancelled_at || new Date().toISOString(),
        }
      : {}),
  });
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const eventId = req.headers.get("webhook-id") || "";
  const headers = {
    "webhook-id": eventId,
    "webhook-signature": req.headers.get("webhook-signature") || "",
    "webhook-timestamp": req.headers.get("webhook-timestamp") || "",
  };

  let event: ReturnType<ReturnType<typeof getDodoClient>["webhooks"]["unwrap"]>;
  try {
    if (!eventId || !rawBody) throw new Error("missing webhook data");
    event = getDodoClient().webhooks.unwrap(rawBody, { headers });
    assertDodoBusiness(event.business_id);
  } catch (error) {
    console.error("[Dodo][Webhook] verification failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return Response.json({ error: "Invalid webhook" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "payment.succeeded":
        await handlePaymentSucceeded(event.data as DodoPayment, eventId, event.type);
        break;
      case "payment.failed": {
        const payment = event.data as DodoPayment;
        const order = await resolveOwnedPayment(payment);
        if (order) {
          await updateOrderDodoStatusByOrderNo(
            order.order_no,
            "failed",
            JSON.stringify(payment),
          );
          if (payment.subscription_id) {
            await updateLatestOrderSubscriptionLifecycle(payment.subscription_id, {
              subscription_status: "past_due",
              provider_event_id: eventId,
            });
          }
        }
        break;
      }
      case "payment.processing":
      case "payment.cancelled": {
        const payment = event.data as DodoPayment;
        const order = await resolveOwnedPayment(payment);
        if (order) {
          await updateOrderDodoStatusByOrderNo(
            order.order_no,
            event.type === "payment.processing" ? "processing" : "cancelled",
            JSON.stringify(payment),
          );
        }
        break;
      }
      case "subscription.active":
      case "subscription.updated":
      case "subscription.on_hold":
      case "subscription.past_due":
      case "subscription.paused":
      case "subscription.unpaused":
      case "subscription.renewed":
      case "subscription.plan_changed":
      case "subscription.update_payment_method":
      case "subscription.cancelled":
      case "subscription.failed":
      case "subscription.expired":
        await handleSubscriptionLifecycle(
          event.data as DodoSubscription,
          eventId,
        );
        break;
      case "refund.succeeded": {
        const refund = event.data as { payment_id: string; refund_id: string };
        const order = await findOrderByDodoPaymentId(refund.payment_id);
        if (order) {
          await updateOrderDodoStatusByOrderNo(
            order.order_no,
            "refunded",
            JSON.stringify(refund),
          );
        }
        break;
      }
      default:
        console.log("[Dodo][Webhook] unrelated event", {
          eventId,
          type: event.type,
        });
    }
    return Response.json({ received: true });
  } catch (error) {
    console.error("[Dodo][Webhook] processing failed", {
      eventId,
      type: event.type,
      message: error instanceof Error ? error.message : "unknown error",
    });
    return Response.json(
      { error: "Webhook processing failed" },
      { status: 500 },
    );
  }
}
