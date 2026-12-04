export const runtime = "nodejs";

import { createHash } from "node:crypto";

import {
  assertAnywayOrganization,
  fetchAnywayOrder,
  getAnywayApiKey,
  getAnywayProductConfig,
  normalizeAnywaySubscriptionEventTime,
  verifyAnywayWebhook,
} from "@/lib/payment/anyway";
import {
  assertRemoteAnywayOrderMatches,
  fulfillVerifiedAnywayInitialOrder,
} from "@/lib/payment/anyway-fulfillment";
import { parseCheckoutAttemptDetail } from "@/lib/payment/checkout-attempt";
import {
  findOrderByOrderNo,
  findOrderByProviderTransactionId,
  findOrderBySubId,
  insertOrder,
  updateLatestOrderSubscriptionLifecycle,
  updateOrderFromAnyway,
} from "@/models/order";
import { updateCreditForOrder } from "@/services/credit";
import type { Order } from "@/types/order";

type AnywayProduct = { id?: string; name?: string };
type AnywayOrderPayload = {
  orderId?: string;
  orgId?: string;
  merchantReference?: string;
  checkoutSessionId?: string;
  merchantMetadata?: Record<string, string>;
  status?: string;
  amountCents?: number;
  currency?: string;
  customerEmail?: string;
  product?: AnywayProduct;
  productId?: string;
  paymentLinkId?: string;
  subscriptionId?: string;
  providerSubscriptionId?: string;
  createdAt?: string;
  updatedAt?: string;
};
type AnywaySubscriptionPayload = {
  subscriptionId?: string;
  orgId?: string;
  status?: string;
  customerEmail?: string;
  product?: AnywayProduct;
  billingInterval?: string;
  amountCents?: number;
  currency?: string;
  currentPeriodEnd?: string;
  cancelAtPeriodEnd?: boolean;
  canceledAt?: string;
  endedAt?: string;
  createdAt?: string;
  updatedAt?: string;
};
type AnywayRefundPayload = {
  refundId?: string;
  orderId?: string;
  orgId?: string;
  merchantReference?: string;
  amountCents?: number;
  currency?: string;
  status?: string;
  fullyRefunded?: boolean;
  createdAt?: string;
  updatedAt?: string;
};
type AnywayEvent = {
  type?: string;
  timestamp?: string;
  data?: {
    order?: AnywayOrderPayload;
    subscription?: AnywaySubscriptionPayload;
    refund?: AnywayRefundPayload;
  };
};

function iso(value: string | undefined, fallback = new Date().toISOString()) {
  return value && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : fallback;
}

function unixSeconds(value?: string) {
  return value && Number.isFinite(Date.parse(value))
    ? Math.floor(Date.parse(value) / 1000)
    : undefined;
}

function expiry(order: Order, periodEnd?: string) {
  if (periodEnd && Number.isFinite(Date.parse(periodEnd))) {
    return new Date(Date.parse(periodEnd) + 24 * 60 * 60 * 1000).toISOString();
  }
  const value = new Date();
  value.setMonth(value.getMonth() + (order.valid_months || 1));
  return value.toISOString();
}

function payloadProductId(payload: { product?: AnywayProduct; productId?: string }) {
  return payload.product?.id || payload.productId || "";
}

function assertOrderMatches(order: Order, payload: AnywayOrderPayload) {
  if (payload.currency?.toLowerCase() !== order.currency.toLowerCase()) {
    throw new Error("Anyway order currency mismatch");
  }
  if (!Number.isSafeInteger(payload.amountCents) || payload.amountCents !== order.amount) {
    throw new Error("Anyway order amount mismatch");
  }
  const expectedProductId =
    order.anyway_product_id ||
    getAnywayProductConfig(order.product_id || "").productId;
  const receivedProductId = payloadProductId(payload);
  if (expectedProductId && receivedProductId !== expectedProductId) {
    throw new Error("Anyway order product mismatch");
  }
  if (payload.merchantReference !== order.order_no) {
    throw new Error("Anyway merchant reference mismatch");
  }
  const detail = parseCheckoutAttemptDetail(order);
  const expectedSessionId =
    typeof detail.anyway_checkout_session_id === "string"
      ? detail.anyway_checkout_session_id
      : "";
  if (
    expectedSessionId &&
    payload.checkoutSessionId &&
    payload.checkoutSessionId !== expectedSessionId
  ) {
    throw new Error("Anyway checkout session mismatch");
  }
}

async function resolveLocalOrder(payload: AnywayOrderPayload): Promise<Order | null> {
  const reference =
    payload.merchantReference || payload.merchantMetadata?.merchant_reference;
  if (!reference) return null;
  const order = await findOrderByOrderNo(reference);
  if (!order || order.payment_provider !== "anyway") {
    // Shared-org broadcast: this event belongs to another site in ORG26ZTHH6U5EANHW.
    return null;
  }
  assertOrderMatches(order, { ...payload, merchantReference: reference });
  return order;
}

async function fulfillRenewalOrder(
  order: Order,
  payload: AnywayOrderPayload,
  eventId: string,
) {
  const transactionId = payload.orderId || "";
  const subscriptionId =
    payload.subscriptionId || payload.providerSubscriptionId || order.sub_id || "";
  if (!transactionId || !subscriptionId) {
    throw new Error("Anyway subscription renewal identifiers are missing");
  }
  const existing = await findOrderByProviderTransactionId(transactionId);
  if (existing) return;

  if (order.sub_id && order.sub_id !== subscriptionId) {
    throw new Error("Anyway renewal belongs to another subscription");
  }

  const paidAt = iso(payload.updatedAt || payload.createdAt);
  const suffix = createHash("sha256").update(`anyway:${transactionId}`).digest("hex");
  const renewal: Order = {
    order_no: `renewal_anyway_${suffix}`,
    created_at: paidAt,
    user_uuid: order.user_uuid,
    user_email: order.user_email,
    amount: order.amount,
    interval: order.interval,
    expired_at: expiry(order),
    status: "paid",
    payment_provider: "anyway",
    credits: order.credits,
    currency: order.currency,
    product_id: order.product_id,
    product_name: order.product_name,
    valid_months: order.valid_months,
    sub_interval_count: order.sub_interval_count,
    sub_cycle_anchor: order.sub_cycle_anchor,
    sub_period_start: order.sub_period_start,
    sub_period_end: order.sub_period_end,
    anyway_order_id: transactionId,
    anyway_payment_link_id: payload.paymentLinkId || order.anyway_payment_link_id,
    anyway_product_id: payloadProductId(payload) || order.anyway_product_id,
    anyway_status: "paid",
    anyway_last_event_at: order.anyway_last_event_at,
    sub_id: subscriptionId,
    sub_times: (order.sub_times || 1) + 1,
    order_type: "subscription_renewal",
    renewal_of_order_no: order.order_no,
    provider_transaction_id: transactionId,
    provider_event_id: eventId,
    subscription_status: "active",
    cancel_at_period_end: false,
    paid_at: paidAt,
    paid_email: payload.customerEmail || order.paid_email || order.user_email,
    paid_detail: JSON.stringify(payload),
    order_detail: JSON.stringify({
      kind: "subscription_renewal",
      provider: "anyway",
      anchor_order_no: order.order_no,
      provider_transaction_id: transactionId,
      provider_event_id: eventId,
    }),
  };
  await insertOrder(renewal);
  if (renewal.credits > 0) await updateCreditForOrder(renewal);
}

async function handleOrderEvent(
  type: string,
  payload: AnywayOrderPayload,
  eventId: string,
): Promise<{ ignored?: string }> {
  assertAnywayOrganization(payload.orgId);
  const order = await resolveLocalOrder(payload);
  if (!order) {
    return { ignored: "other_site_order" };
  }

  if (type === "order.paid") {
    if (!getAnywayApiKey() || !payload.orderId) {
      throw new Error("Anyway Merchant API verification requires orderId and API key");
    }
    const remote = await fetchAnywayOrder(payload.orderId);
    assertRemoteAnywayOrderMatches(order, remote);

    if (order.status === "paid" && order.interval !== "one-time") {
      await fulfillRenewalOrder(order, payload, eventId);
      return {};
    }

    await fulfillVerifiedAnywayInitialOrder({
      order,
      remote: {
        ...remote,
        subscriptionId:
          remote.subscriptionId ||
          payload.subscriptionId ||
          payload.providerSubscriptionId,
      },
      eventId,
      paidDetail: JSON.stringify(payload),
    });
    return {};
  }

  if (order.status === "paid" || order.status === "refunded") return {};
  await updateOrderFromAnyway(order.order_no, {
    anyway_order_id: payload.orderId,
    anyway_status: type === "order.failed" ? "failed" : "pending",
    provider_event_id: eventId,
    paid_detail: JSON.stringify(payload),
  });
  return {};
}

function lifecycle(type: string, payload: AnywaySubscriptionPayload) {
  if (type === "subscription.ended") return "cancelled" as const;
  if (type === "subscription.expired") return "expired" as const;
  if (payload.cancelAtPeriodEnd) return "cancel_scheduled" as const;
  const status = payload.status?.toLowerCase();
  if (status === "active") return "active" as const;
  if (status === "past_due") return "past_due" as const;
  if (status === "cancelled" || status === "canceled") return "cancelled" as const;
  return "unknown" as const;
}

async function handleSubscriptionEvent(
  type: string,
  payload: AnywaySubscriptionPayload,
  eventId: string,
  envelopeTimestamp: string | undefined,
): Promise<{ ignored?: string }> {
  assertAnywayOrganization(payload.orgId);
  if (!payload.subscriptionId) return { ignored: "missing_subscription_id" };
  const order = await findOrderBySubId(payload.subscriptionId);
  if (!order || order.payment_provider !== "anyway") {
    // Shared-org broadcast: subscription belongs to another site in ORG26ZTHH6U5EANHW.
    return { ignored: "other_site_subscription" };
  }
  const eventTimestamp = payload.updatedAt || envelopeTimestamp;
  const eventAt = normalizeAnywaySubscriptionEventTime(
    order.anyway_last_event_at,
    eventTimestamp,
  );
  if (!eventAt) return {};
  const expectedProductId =
    order.anyway_product_id ||
    getAnywayProductConfig(order.product_id || "").productId;
  if (expectedProductId && payload.product?.id && payload.product.id !== expectedProductId) {
    throw new Error("Anyway subscription product mismatch");
  }
  if (payload.amountCents != null && payload.amountCents !== order.amount) {
    throw new Error("Anyway subscription amount mismatch");
  }
  if (payload.currency && payload.currency.toLowerCase() !== order.currency.toLowerCase()) {
    throw new Error("Anyway subscription currency mismatch");
  }
  const status = lifecycle(type, payload);
  await updateLatestOrderSubscriptionLifecycle(payload.subscriptionId, {
    subscription_status: status,
    cancel_at_period_end: Boolean(payload.cancelAtPeriodEnd),
    provider_event_id: eventId,
    anyway_last_event_at: eventAt,
    sub_period_end: unixSeconds(payload.currentPeriodEnd),
    expired_at: expiry(order, payload.currentPeriodEnd),
    ...(status === "cancelled" || status === "expired"
      ? {
          cancellation_source: "anyway",
          cancellation_requested_at: iso(payload.canceledAt || payload.endedAt),
          cancelled_at: iso(payload.endedAt || payload.canceledAt),
        }
      : {}),
  });
  return {};
}

async function handleRefundEvent(
  type: string,
  payload: AnywayRefundPayload,
  eventId: string,
): Promise<{ ignored?: string }> {
  assertAnywayOrganization(payload.orgId);
  const order =
    (payload.orderId ? await findOrderByProviderTransactionId(payload.orderId) : undefined) ||
    (payload.merchantReference ? await findOrderByOrderNo(payload.merchantReference) : undefined);

  if (!order || order.payment_provider !== "anyway") {
    return { ignored: "other_site_refund" };
  }

  if (type === "refund.succeeded" && payload.fullyRefunded) {
    await updateOrderFromAnyway(order.order_no, {
      status: "refunded",
      anyway_status: "refunded",
      provider_event_id: eventId,
      paid_detail: JSON.stringify(payload),
    });
  }
  return {};
}

export async function GET() {
  return Response.json(
    { ok: true, provider: "anyway" },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const eventId = req.headers.get("webhook-id") || "";
  try {
    await verifyAnywayWebhook({
      rawBody,
      webhookId: eventId,
      timestamp: req.headers.get("webhook-timestamp"),
      signature: req.headers.get("webhook-signature"),
    });
  } catch (error) {
    console.error("[Anyway][Webhook] verification failed", {
      message: error instanceof Error ? error.message : "unknown error",
    });
    return Response.json({ error: "Invalid webhook" }, { status: 401 });
  }

  let event: AnywayEvent;
  try {
    event = JSON.parse(rawBody) as AnywayEvent;
  } catch {
    return Response.json({ error: "Invalid webhook body" }, { status: 400 });
  }

  try {
    let outcome: { ignored?: string } = {};
    if (event.type?.startsWith("order.") && event.data?.order) {
      outcome = await handleOrderEvent(event.type, event.data.order, eventId);
    } else if (event.type?.startsWith("subscription.") && event.data?.subscription) {
      outcome = await handleSubscriptionEvent(
        event.type,
        event.data.subscription,
        eventId,
        event.timestamp,
      );
    } else if (event.type?.startsWith("refund.") && event.data?.refund) {
      outcome = await handleRefundEvent(event.type, event.data.refund, eventId);
    }
    return Response.json(
      outcome.ignored
        ? { received: true, ignored: outcome.ignored }
        : { received: true },
    );
  } catch (error) {
    console.error("[Anyway][Webhook] processing failed", {
      eventId,
      type: event.type,
      message: error instanceof Error ? error.message : "unknown error",
    });
    return Response.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
