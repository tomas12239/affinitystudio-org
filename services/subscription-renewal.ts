import { getSupabaseAdminClient } from "@/models/db-admin";
import { getTableName } from "@/models/db";

export type DodoSubscriptionPayment = {
  eventId: string;
  eventType: string;
  transactionId: string;
  subscriptionId: string;
  anchorOrderNo: string;
  amountPaid: number;
  currency: string;
  paidAt: string;
  periodStart?: number;
  periodEnd?: number;
  expiredAt: string;
  paidDetail: string;
};

export type FulfillmentResult = {
  result: "created" | "duplicate";
  renewal_order_no: string;
  credits_granted: number;
  transaction_id: string;
};

function validate(payment: DodoSubscriptionPayment) {
  if (
    !payment.eventId ||
    !payment.eventType ||
    !payment.transactionId ||
    !payment.subscriptionId ||
    !payment.anchorOrderNo
  ) {
    throw new Error("Dodo subscription payment identifiers are required");
  }
  if (!Number.isSafeInteger(payment.amountPaid) || payment.amountPaid < 0) {
    throw new Error("Dodo subscription amount is invalid");
  }
  if (
    !Number.isFinite(Date.parse(payment.paidAt)) ||
    !Number.isFinite(Date.parse(payment.expiredAt))
  ) {
    throw new Error("Dodo subscription dates are invalid");
  }
}

function firstRow(data: unknown): FulfillmentResult {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") {
    throw new Error("Dodo fulfillment RPC returned no result");
  }
  return row as FulfillmentResult;
}

async function callRpc(
  name: "fulfill_subscription_renewal" | "record_subscription_initial_payment",
  payment: DodoSubscriptionPayment,
) {
  validate(payment);
  const { data, error } = await getSupabaseAdminClient().rpc(
    getTableName(name),
    {
      p_provider: "dodo",
      p_event_id: payment.eventId,
      p_event_type: payment.eventType,
      p_transaction_id: payment.transactionId,
      p_subscription_id: payment.subscriptionId,
      p_anchor_order_no: payment.anchorOrderNo,
      p_amount: payment.amountPaid,
      p_currency: payment.currency.toLowerCase(),
      p_paid_at: payment.paidAt,
      p_period_start: payment.periodStart ?? null,
      p_period_end: payment.periodEnd ?? null,
      p_expired_at: payment.expiredAt,
      p_paid_detail: payment.paidDetail,
    },
  );
  if (error) throw error;
  return firstRow(data);
}

export function recordDodoSubscriptionInitialPayment(
  payment: DodoSubscriptionPayment,
) {
  return callRpc("record_subscription_initial_payment", payment);
}

export function fulfillDodoSubscriptionRenewal(
  payment: DodoSubscriptionPayment,
) {
  return callRpc("fulfill_subscription_renewal", payment);
}
