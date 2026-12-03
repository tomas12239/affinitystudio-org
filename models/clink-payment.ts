import { getSupabaseClient, getTableName } from "@/models/db";
import { getSupabaseAdminClient } from "@/models/db-admin";
import type { Order } from "@/types/order";

export type ClinkRenewalPayment = {
  eventId: string;
  eventType: string;
  transactionId: string;
  clinkOrderId?: string;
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

export async function fulfillClinkSubscriptionRenewal(
  payment: ClinkRenewalPayment,
) {
  const { data, error } = await getSupabaseAdminClient().rpc(
    getTableName("fulfill_clink_subscription_renewal"),
    {
      p_event_id: payment.eventId,
      p_event_type: payment.eventType,
      p_transaction_id: payment.transactionId,
      p_clink_order_id: payment.clinkOrderId || null,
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
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") {
    throw new Error("Clink renewal fulfillment returned no result");
  }
  return row;
}

export async function updateOrderClinkSession(params: {
  orderNo: string;
  sessionId: string;
  orderDetail: string;
}) {
  const { error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update({
      payment_provider: "clink",
      clink_session_id: params.sessionId,
      clink_status: "open",
      order_detail: params.orderDetail,
    })
    .eq("order_no", params.orderNo);
  if (error) throw error;
}

export async function findOrderByClinkSessionId(
  sessionId: string,
): Promise<Order | undefined> {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .select("*")
    .eq("clink_session_id", sessionId)
    .maybeSingle();
  return error || !data ? undefined : (data as Order);
}

export async function findOrderByClinkOrderId(
  orderId: string,
): Promise<Order | undefined> {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .select("*")
    .eq("clink_order_id", orderId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return error || !data ? undefined : (data as Order);
}

export async function claimClinkWebhookEvent(event: {
  id: string;
  type: string;
  created: number;
  payload: unknown;
}) {
  const { data, error } = await getSupabaseClient().rpc(
    getTableName("claim_clink_webhook_event"),
    {
      p_event_id: event.id,
      p_event_type: event.type,
      p_event_created: event.created,
      p_payload: event.payload,
    },
  );
  if (error) throw error;
  return data === true;
}

export async function completeClinkWebhookEvent(eventId: string) {
  const { error } = await getSupabaseClient()
    .from(getTableName("clink_webhook_events"))
    .update({
      status: "processed",
      processed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      last_error: null,
    })
    .eq("event_id", eventId);
  if (error) throw error;
}

export async function failClinkWebhookEvent(eventId: string, error: unknown) {
  const message = error instanceof Error ? error.message : "unknown error";
  const { error: updateError } = await getSupabaseClient()
    .from(getTableName("clink_webhook_events"))
    .update({
      status: "failed",
      updated_at: new Date().toISOString(),
      last_error: message.slice(0, 500),
    })
    .eq("event_id", eventId);
  if (updateError) throw updateError;
}

const ATTEMPT_STATUS_RANK: Record<string, number> = {
  pending: 1,
  action_required: 2,
  failed: 3,
  succeeded: 4,
};

export async function recordClinkPaymentAttempt(params: {
  clinkOrderId: string;
  merchantOrderNo: string;
  clinkSessionId: string;
  status: keyof typeof ATTEMPT_STATUS_RANK;
  eventCreated: number;
  isCreatedEvent?: boolean;
  failureCode?: string;
  failureMessage?: string;
}) {
  const client = getSupabaseClient();
  const rank = ATTEMPT_STATUS_RANK[params.status];
  const row = {
    clink_order_id: params.clinkOrderId,
    merchant_order_no: params.merchantOrderNo,
    clink_session_id: params.clinkSessionId,
    status: params.status,
    status_rank: rank,
    attempt_created: params.isCreatedEvent ? params.eventCreated : null,
    last_event_created: params.eventCreated,
    failure_code: params.failureCode || null,
    failure_message: params.failureMessage?.slice(0, 500) || null,
    updated_at: new Date().toISOString(),
  };

  const { error: insertError } = await client
    .from(getTableName("clink_payment_attempts"))
    .upsert(row, { onConflict: "clink_order_id", ignoreDuplicates: true });
  if (insertError) throw insertError;

  const { data: existing, error: readError } = await client
    .from(getTableName("clink_payment_attempts"))
    .select("*")
    .eq("clink_order_id", params.clinkOrderId)
    .single();
  if (readError || !existing) throw readError || new Error("Clink attempt was not stored");
  if (
    existing.merchant_order_no !== params.merchantOrderNo ||
    existing.clink_session_id !== params.clinkSessionId
  ) {
    throw new Error("Clink payment attempt ownership mismatch");
  }

  if (
    rank > Number(existing.status_rank || 0) ||
    (rank === Number(existing.status_rank || 0) &&
      params.eventCreated >= Number(existing.last_event_created || 0))
  ) {
    const { error: updateError } = await client
      .from(getTableName("clink_payment_attempts"))
      .update({
        status: params.status,
        status_rank: rank,
        last_event_created: params.eventCreated,
        attempt_created:
          existing.attempt_created ||
          (params.isCreatedEvent ? params.eventCreated : null),
        failure_code: params.failureCode || null,
        failure_message: params.failureMessage?.slice(0, 500) || null,
        updated_at: new Date().toISOString(),
      })
      .eq("clink_order_id", params.clinkOrderId)
      .lte("status_rank", rank);
    if (updateError) throw updateError;
  }
}

export async function updateOrderFromClink(
  orderNo: string,
  update: Partial<Order>,
) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update(update)
    .eq("order_no", orderNo)
    .select("*")
    .single();
  if (error) throw error;
  return data as Order;
}
