import "server-only";

import catalog from "@/data/waffo-product-catalog.json";
import { resolveWaffoRenewalPeriod } from "@/lib/payment/waffo-period";
import type { WaffoEvent } from "@/lib/payment/waffo";
import { getSupabaseAdminClient } from "@/models/db-admin";
import { getTableName } from "@/models/db";
import type { Order } from "@/types/order";

function reference(event: WaffoEvent) {
  return event.data.orderMerchantExternalId || event.data.orderMetadata?.orderNo;
}

function parsedDate(value?: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value);
  return Number.isFinite(date.getTime()) ? date : undefined;
}

function providerEnd(value?: string): string | undefined {
  const date = parsedDate(value);
  if (!date) return undefined;
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) date.setUTCHours(23, 59, 59, 999);
  return date.toISOString();
}

function amountInMinorUnits(value: string | number | undefined) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Invalid Waffo amount");
  return Math.round(amount * 100);
}

async function originalOrder(event: WaffoEvent): Promise<Order> {
  if (event.storeId !== catalog.storeId) throw new Error("Unexpected Waffo store");
  const orderNo = reference(event);
  if (!orderNo) throw new Error("Missing merchant order reference");
  const { data, error } = await getSupabaseAdminClient()
    .from(getTableName("orders"))
    .select("*")
    .eq("order_no", orderNo)
    .single();
  if (error || !data || data.payment_provider !== "waffo") {
    throw new Error("Waffo order not found");
  }
  const order = data as Order;
  if (
    event.data.merchantProvidedBuyerIdentity &&
    event.data.merchantProvidedBuyerIdentity !== order.user_uuid
  ) {
    throw new Error("Waffo buyer identity mismatch");
  }
  if (event.data.productId) {
    const detail = JSON.parse(order.order_detail || "{}") as { productId?: string };
    if (detail.productId !== event.data.productId) throw new Error("Waffo product mismatch");
  }
  if (
    event.data.buyerEmail &&
    event.data.buyerEmail.toLowerCase() !== order.user_email.toLowerCase()
  ) {
    throw new Error("Waffo buyer mismatch");
  }
  return order;
}

function currentExpiry(order: Order) {
  return order.sub_period_end
    ? new Date(order.sub_period_end * 1000).toISOString()
    : order.expired_at;
}

async function paidEvent(event: WaffoEvent) {
  const order = await originalOrder(event);
  const paymentId = event.data.paymentId ||
    (event.eventId.startsWith("PAY_") ? event.eventId : undefined);
  if (!paymentId) throw new Error("Missing Waffo payment ID");
  if (event.data.periodNumber !== undefined && event.data.periodNumber < 1) {
    throw new Error("Waffo payment has no billable period");
  }
  const listedAmount = event.data.listPrice?.total ?? event.data.amount;
  const chargedAmount = event.data.chargedAmount ?? event.data.amount ?? listedAmount;
  if (listedAmount === undefined || chargedAmount === undefined || !event.data.currency) {
    throw new Error("Incomplete Waffo payment event");
  }
  const paidAt = parsedDate(event.timestamp);
  if (!paidAt) throw new Error("Invalid payment time");

  let start: string | null = null;
  let end: string | null = null;
  if (order.interval !== "one-time") {
    const eventStart = parsedDate(
      event.data.currentPeriodStart || event.data.paymentDate || event.timestamp,
    );
    if (!eventStart) throw new Error("Missing subscription period start");
    start = eventStart.toISOString();
    const explicitEnd = providerEnd(event.data.currentPeriodEnd);
    if (event.data.currentPeriodEnd && !explicitEnd) {
      throw new Error("Invalid provider period end");
    }
    if (order.status === "created") {
      end = explicitEnd || order.expired_at;
    } else {
      const expiry = currentExpiry(order);
      const storedStart = order.sub_period_start
        ? new Date(order.sub_period_start * 1000)
        : undefined;
      const storedEnd = order.sub_period_end
        ? new Date(order.sub_period_end * 1000)
        : undefined;
      const periodAlreadyAdvanced = event.data.periodNumber !== undefined &&
        event.data.periodNumber > (order.sub_times || 1) &&
        storedStart && storedEnd &&
        Math.abs(eventStart.getTime() - storedStart.getTime()) < 2 * 24 * 60 * 60 * 1000;
      const samePeriod = event.data.periodNumber === 1 ||
        (event.data.periodNumber === undefined &&
          eventStart.getTime() < new Date(expiry).getTime() - 2 * 24 * 60 * 60 * 1000);
      if (periodAlreadyAdvanced && storedStart && storedEnd) {
        start = storedStart.toISOString();
        end = storedEnd.toISOString();
      } else if (samePeriod) {
        end = explicitEnd || expiry;
      } else {
        const period = resolveWaffoRenewalPeriod({
          currentPeriodStart: event.data.currentPeriodStart,
          currentPeriodEnd: event.data.currentPeriodEnd,
          paymentDate: event.data.paymentDate,
          timestamp: event.timestamp,
        }, order.valid_months || (order.interval === "year" ? 12 : 1), expiry);
        start = period.start;
        end = period.end;
      }
    }
  }

  const { error } = await getSupabaseAdminClient().rpc("phototea_waffo_apply_payment", {
    p_initial_order_no: order.order_no,
    p_payment_id: paymentId,
    p_event_id: event.id,
    p_event_type: event.eventType,
    p_provider_order_id: event.data.orderId || null,
    p_amount: amountInMinorUnits(listedAmount),
    p_charged_amount: amountInMinorUnits(chargedAmount),
    p_currency: event.data.currency,
    p_paid_at: paidAt.toISOString(),
    p_period_start: start,
    p_period_end: end,
    p_period_number: event.data.periodNumber ?? null,
  });
  if (error) throw error;
}

async function lifecycleEvent(event: WaffoEvent) {
  const order = await originalOrder(event);
  const status = event.eventType === "subscription.canceling" ? "cancel_scheduled"
    : event.eventType === "subscription.canceled" ? "cancelled"
      : event.eventType === "subscription.past_due" ? "past_due" : "active";
  const db = getSupabaseAdminClient();
  const { error } = await db.from(getTableName("orders")).update({
    subscription_status: status,
    provider_order_id: event.data.orderId || order.provider_order_id,
    sub_id: event.data.orderId || order.sub_id,
    cancel_at_period_end: status === "cancel_scheduled",
  }).eq("order_no", order.order_no).eq("payment_provider", "waffo");
  if (error) throw error;

  if (["subscription.activated", "subscription.renewed", "subscription.recovered"].includes(event.eventType)) {
    const start = parsedDate(event.data.currentPeriodStart);
    const end = providerEnd(event.data.currentPeriodEnd);
    if (start && end && event.data.periodNumber) {
      const result = await db.rpc("phototea_waffo_reconcile_subscription_period", {
        p_initial_order_no: order.order_no,
        p_period_number: event.data.periodNumber,
        p_period_start: start.toISOString(),
        p_period_end: end,
      });
      if (result.error) throw result.error;
    }
  }
}

async function refundEvent(event: WaffoEvent) {
  if (event.storeId !== catalog.storeId || !event.data.paymentId) {
    throw new Error("Unexpected Waffo refund");
  }
  const db = getSupabaseAdminClient();
  if (event.eventType === "refund.failed") {
    const { error } = await db.from(getTableName("orders"))
      .update({ refund_status: "failed" })
      .eq("provider_payment_id", event.data.paymentId)
      .eq("payment_provider", "waffo");
    if (error) throw error;
    return;
  }
  const refundedAmount = event.data.refundedAmount ?? event.data.amount;
  const refundedAt = parsedDate(event.timestamp);
  if (refundedAmount === undefined || !event.data.currency || !refundedAt) {
    throw new Error("Incomplete Waffo refund");
  }
  const { error } = await db.rpc("phototea_waffo_apply_full_refund", {
    p_payment_id: event.data.paymentId,
    p_event_id: event.id,
    p_amount: amountInMinorUnits(refundedAmount),
    p_currency: event.data.currency,
    p_refunded_at: refundedAt.toISOString(),
  });
  if (error) throw error;
}

export async function handleWaffoEvent(event: WaffoEvent) {
  switch (event.eventType) {
    case "order.completed":
    case "subscription.payment_succeeded":
      await paidEvent(event);
      return;
    case "subscription.activated":
    case "subscription.renewed":
    case "subscription.recovered":
    case "subscription.canceling":
    case "subscription.uncanceled":
    case "subscription.updated":
    case "subscription.canceled":
    case "subscription.past_due":
      await lifecycleEvent(event);
      return;
    case "refund.succeeded":
    case "refund.failed":
      await refundEvent(event);
      return;
    default:
      throw new Error(`Unexpected Waffo event: ${event.eventType}`);
  }
}
