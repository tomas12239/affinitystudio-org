import {
  findOrderByClinkOrderId,
  findOrderByClinkSessionId,
  fulfillClinkSubscriptionRenewal,
  recordClinkPaymentAttempt,
  updateOrderFromClink,
} from "@/models/clink-payment";
import {
  findOrderByOrderNo,
  findOrderBySubId,
  updateLatestOrderSubscriptionLifecycle,
} from "@/models/order";
import { updateAffiliateForOrder } from "@/services/affiliate";
import { updateCreditForOrder } from "@/services/credit";
import type { Order } from "@/types/order";

export const CLINK_COMMERCE_EVENTS = new Set([
  "session.complete",
  "session.expired",
  "order.created",
  "order.succeeded",
  "order.failed",
  "order.next_action",
  "refund.created",
  "refund.succeeded",
  "refund.failed",
  "subscription.created",
  "subscription.trialing",
  "subscription.activated",
  "subscription.incomplete_expired",
  "subscription.past_due",
  "subscription.cancelled",
  "subscription.updated.plan_changed",
  "subscription.updated.plan_change_canceled",
  "subscription.updated.renewed",
  "subscription.updated.cancel_at_period_end_set",
  "subscription.updated.cancel_at_period_end_revoked",
  "invoice.open",
  "invoice.paid",
  "invoice.void",
  "dispute.created",
  "dispute.updated",
  "dispute.won",
  "dispute.lost",
  "dispute.closed",
  "payment_method.added",
  "payment_method.default_change",
  "payment_method.update",
]);

export type ClinkWebhookEvent = {
  id: string;
  object: "event";
  created: number;
  type: string;
  data: { object: Record<string, unknown> };
};

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function numberValue(value: unknown) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : undefined;
}

function unixSeconds(value: unknown) {
  const numeric = numberValue(value);
  if (!numeric || !Number.isSafeInteger(numeric)) return undefined;
  return numeric > 10_000_000_000 ? Math.floor(numeric / 1000) : numeric;
}

function amountToMinor(value: unknown, currency: string) {
  const text = String(value ?? "").trim();
  if (!/^(0|[1-9]\d*)(\.\d{1,4})?$/.test(text)) {
    throw new Error("Clink amount is invalid");
  }
  const zeroDecimal = new Set(["JPY", "KRW", "IDR"]);
  if (zeroDecimal.has(currency)) {
    if (text.includes(".")) throw new Error("Clink amount has invalid precision");
    return Number(text);
  }
  const [whole, fraction = ""] = text.split(".");
  if (fraction.length > 2) throw new Error("Clink amount has invalid precision");
  const minor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(minor)) throw new Error("Clink amount is too large");
  return minor;
}

function eventObject(event: ClinkWebhookEvent) {
  return event.data.object;
}

async function resolveOwnedOrder(
  object: Record<string, unknown>,
  requireBoth = false,
) {
  const merchantReferenceId = stringValue(object.merchantReferenceId);
  const sessionId = stringValue(object.sessionId);

  if (requireBoth && (!merchantReferenceId || !sessionId)) {
    throw new Error("Clink event is missing order ownership identifiers");
  }

  const byReference = merchantReferenceId
    ? await findOrderByOrderNo(merchantReferenceId)
    : undefined;
  const bySession = sessionId
    ? await findOrderByClinkSessionId(sessionId)
    : undefined;

  if (merchantReferenceId && sessionId) {
    if (!byReference || !bySession || byReference.order_no !== bySession.order_no) {
      throw new Error("Clink event order/session ownership mismatch");
    }
    if (byReference.clink_session_id !== sessionId) {
      throw new Error("Clink event session does not match the merchant order");
    }
    return byReference;
  }

  return byReference || bySession;
}

function nextExpiry(order: Order, periodEnd?: number) {
  if (periodEnd) return new Date((periodEnd + 24 * 60 * 60) * 1000).toISOString();
  const expiry = new Date();
  expiry.setMonth(expiry.getMonth() + (order.valid_months || 1));
  return expiry.toISOString();
}

async function fulfillClinkRenewal(params: {
  event: ClinkWebhookEvent;
  object: Record<string, unknown>;
  order: Order;
  transactionId: string;
  subscriptionId: string;
}) {
  const currency = stringValue(params.object.paymentCurrency)?.toUpperCase();
  if (!currency) throw new Error("Clink renewal currency is missing");
  const amount = amountToMinor(
    params.object.amountPaid ?? params.object.amountTotal ?? params.object.amount,
    currency,
  );
  const periodStart = unixSeconds(
    params.object.periodStart ?? params.object.currentPeriodStart,
  );
  const periodEnd = unixSeconds(
    params.object.periodEnd ?? params.object.currentPeriodEnd,
  );

  await fulfillClinkSubscriptionRenewal({
    eventId: params.event.id,
    eventType: params.event.type,
    transactionId: params.transactionId,
    clinkOrderId: stringValue(params.object.orderId),
    subscriptionId: params.subscriptionId,
    anchorOrderNo: params.order.order_no,
    amountPaid: amount,
    currency,
    paidAt: new Date(params.event.created).toISOString(),
    periodStart,
    periodEnd,
    expiredAt: nextExpiry(params.order, periodEnd),
    paidDetail: JSON.stringify(params.object),
  });
}

async function handleOrderEvent(event: ClinkWebhookEvent) {
  const object = eventObject(event);
  const order = await resolveOwnedOrder(object, true);
  if (!order || order.payment_provider !== "clink") {
    throw new Error("Clink merchant order was not found");
  }

  const clinkOrderId = stringValue(object.orderId);
  const sessionId = stringValue(object.sessionId);
  if (!clinkOrderId || !sessionId) {
    throw new Error("Clink order event is missing identifiers");
  }

  const attemptStatus = {
    "order.created": "pending",
    "order.next_action": "action_required",
    "order.failed": "failed",
    "order.succeeded": "succeeded",
  }[event.type] as "pending" | "action_required" | "failed" | "succeeded";

  await recordClinkPaymentAttempt({
    clinkOrderId,
    merchantOrderNo: order.order_no,
    clinkSessionId: sessionId,
    status: attemptStatus,
    eventCreated: event.created,
    isCreatedEvent: event.type === "order.created",
    failureCode: stringValue(object.failureCode),
    failureMessage: stringValue(object.failureMessage),
  });

  if (event.type !== "order.succeeded") {
    if (order.status !== "paid") {
      await updateOrderFromClink(order.order_no, {
        clink_order_id: clinkOrderId,
        clink_status: attemptStatus,
        clink_last_event_created: event.created,
        paid_detail: JSON.stringify(object),
      });
    }
    return;
  }

  const currency = stringValue(object.paymentCurrency)?.toUpperCase();
  if (!currency || currency.toLowerCase() !== order.currency.toLowerCase()) {
    throw new Error("Clink payment currency mismatch");
  }
  if (amountToMinor(object.amountTotal, currency) !== order.amount) {
    throw new Error("Clink payment amount mismatch");
  }

  const subscriptionId = stringValue(object.subscriptionId);
  const invoiceId = stringValue(object.invoiceId);
  const isRenewal =
    Boolean(subscriptionId) &&
    order.status === "paid" &&
    order.clink_order_id !== clinkOrderId;

  if (isRenewal && subscriptionId) {
    await fulfillClinkRenewal({
      event,
      object,
      order,
      transactionId: invoiceId || clinkOrderId,
      subscriptionId,
    });
    return;
  }

  const paidAt = new Date(event.created).toISOString();
  await updateOrderFromClink(order.order_no, {
    status: "paid",
    paid_at: paidAt,
    paid_email: stringValue(object.customerEmail) || order.user_email,
    paid_detail: JSON.stringify(object),
    clink_order_id: clinkOrderId,
    clink_status: "succeeded",
    clink_last_event_created: event.created,
    provider_event_id: event.id,
    provider_transaction_id: invoiceId || clinkOrderId,
    ...(subscriptionId
      ? {
          sub_id: subscriptionId,
          order_type: "subscription_initial",
          subscription_status: "active",
          cancel_at_period_end: false,
        }
      : {}),
  });

  if (order.credits > 0) {
    await updateCreditForOrder(order);
    await updateAffiliateForOrder(order);
  }
}

async function handleSessionEvent(event: ClinkWebhookEvent) {
  const object = eventObject(event);
  const order = await resolveOwnedOrder(object, true);
  if (!order || order.payment_provider !== "clink") {
    throw new Error("Clink session owner was not found");
  }
  if (
    order.clink_last_event_created &&
    event.created < order.clink_last_event_created
  ) {
    return;
  }
  await updateOrderFromClink(order.order_no, {
    clink_status: event.type === "session.complete" ? "completed" : "expired",
    clink_last_event_created: event.created,
  });
}

async function handleSubscriptionEvent(event: ClinkWebhookEvent) {
  const object = eventObject(event);
  const subscriptionId = stringValue(object.subscriptionId);
  if (!subscriptionId) throw new Error("Clink subscription ID is missing");

  let order = await resolveOwnedOrder(object);
  order ||= await findOrderBySubId(subscriptionId);
  if (!order || order.payment_provider !== "clink") {
    throw new Error("Clink subscription owner was not found");
  }
  if (order.sub_id && order.sub_id !== subscriptionId) {
    throw new Error("Clink subscription ownership mismatch");
  }

  const status =
    event.type === "subscription.trialing"
      ? "active"
      : event.type === "subscription.activated"
        ? "active"
        : event.type === "subscription.past_due"
          ? "past_due"
          : event.type === "subscription.cancelled"
            ? "cancelled"
            : event.type === "subscription.incomplete_expired"
              ? "expired"
              : event.type === "subscription.updated.cancel_at_period_end_set"
                ? "cancel_scheduled"
                : event.type === "subscription.updated.renewed"
                  ? "renewed"
                  : order.subscription_status || "pending";
  const cancelScheduled =
    event.type === "subscription.updated.cancel_at_period_end_set"
      ? true
      : event.type === "subscription.updated.cancel_at_period_end_revoked"
        ? false
        : order.cancel_at_period_end;
  const periodStart = unixSeconds(
    object.currentPeriodStart ?? object.periodStart,
  );
  const periodEnd = unixSeconds(object.currentPeriodEnd ?? object.periodEnd);

  if (!order.sub_id) {
    order = await updateOrderFromClink(order.order_no, { sub_id: subscriptionId });
  }
  await updateLatestOrderSubscriptionLifecycle(subscriptionId, {
    subscription_status: status,
    cancel_at_period_end: Boolean(cancelScheduled),
    provider_event_id: event.id,
    sub_period_start: periodStart,
    sub_period_end: periodEnd,
    expired_at: periodEnd ? nextExpiry(order, periodEnd) : order.expired_at,
    ...(status === "cancelled"
      ? { cancelled_at: new Date(event.created).toISOString() }
      : {}),
  });
}

async function handleInvoiceEvent(event: ClinkWebhookEvent) {
  const object = eventObject(event);
  const subscriptionId = stringValue(object.subscriptionId);
  const invoiceId = stringValue(object.invoiceId);
  if (!subscriptionId || !invoiceId) {
    throw new Error("Clink invoice identifiers are missing");
  }
  const order = await findOrderBySubId(subscriptionId);
  if (!order || order.payment_provider !== "clink") {
    throw new Error("Clink invoice owner was not found");
  }
  if (event.type === "invoice.paid") {
    if (order.provider_transaction_id !== invoiceId) {
      await fulfillClinkRenewal({
        event,
        object,
        order,
        transactionId: invoiceId,
        subscriptionId,
      });
    }
    return;
  }
  await updateOrderFromClink(order.order_no, {
    clink_status: event.type === "invoice.void" ? "invoice_void" : "invoice_open",
    clink_last_event_created: event.created,
  });
}

async function handleRefundOrDispute(event: ClinkWebhookEvent) {
  const object = eventObject(event);
  const clinkOrderId = stringValue(object.orderId) || stringValue(object.clinkOrderId);
  if (!clinkOrderId) throw new Error("Clink event order ID is missing");
  const order = await findOrderByClinkOrderId(clinkOrderId);
  if (!order || order.payment_provider !== "clink") {
    throw new Error("Clink event owner was not found");
  }
  await updateOrderFromClink(order.order_no, {
    clink_status: event.type,
    clink_last_event_created: event.created,
    paid_detail: JSON.stringify(object),
  });
}

export function parseClinkWebhookEvent(rawBody: string): ClinkWebhookEvent {
  let value: unknown;
  try {
    value = JSON.parse(rawBody);
  } catch {
    throw new Error("Clink webhook body is not valid JSON");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Clink webhook envelope is invalid");
  }
  const event = value as Partial<ClinkWebhookEvent>;
  if (
    !event.id?.startsWith("event_") ||
    event.object !== "event" ||
    !Number.isSafeInteger(event.created) ||
    Number(event.created) < 1_000_000_000_000 ||
    !event.type ||
    !CLINK_COMMERCE_EVENTS.has(event.type) ||
    !event.data ||
    typeof event.data.object !== "object" ||
    event.data.object === null ||
    Array.isArray(event.data.object)
  ) {
    throw new Error("Clink webhook envelope or event type is unsupported");
  }
  return event as ClinkWebhookEvent;
}

export async function processClinkWebhookEvent(event: ClinkWebhookEvent) {
  if (event.type.startsWith("order.")) return handleOrderEvent(event);
  if (event.type.startsWith("session.")) return handleSessionEvent(event);
  if (event.type.startsWith("subscription.")) return handleSubscriptionEvent(event);
  if (event.type.startsWith("invoice.")) return handleInvoiceEvent(event);
  if (event.type.startsWith("refund.") || event.type.startsWith("dispute.")) {
    return handleRefundOrDispute(event);
  }
  // payment_method.* events are intentionally accepted but do not mutate the
  // merchant order model because this project does not persist saved methods.
}
