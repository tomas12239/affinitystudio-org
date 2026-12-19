import { attachOrderLanguage } from "@/lib/payment/checkout-language-server";
import { Order } from "@/types/order";
import { getSupabaseClient, getTableName } from "@/models/db";

export enum OrderStatus {
  Created = "created",
  Paid = "paid",
  Deleted = "deleted",
}

export type SubscriptionLifecycleUpdate = Pick<
  Order,
  | "subscription_status"
  | "cancel_at_period_end"
  | "cancellation_reason"
  | "cancellation_source"
  | "cancellation_requested_at"
  | "cancelled_at"
  | "retention_offer"
  | "retention_claimed_at"
  | "provider_event_id"
  | "anyway_last_event_at"
  | "sub_period_start"
  | "sub_period_end"
  | "expired_at"
>;

export async function insertOrder(order: Order) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from(getTableName("orders")).insert(await attachOrderLanguage(order, true));

  if (error) {
    throw error;
  }

  return data;
}

export async function findOrderByOrderNo(
  order_no: string
): Promise<Order | undefined> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .select("*")
    .eq("order_no", order_no)
    .single();

  if (error) {
    return undefined;
  }

  return data;
}

export async function getFirstPaidOrderByUserUuid(
  user_uuid: string
): Promise<Order | undefined> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .select("*")
    .eq("user_uuid", user_uuid)
    .eq("status", "paid")
    .order("created_at", { ascending: true })
    .limit(1)
    .single();

  if (error) {
    return undefined;
  }

  return data;
}

export async function getFirstPaidOrderByUserEmail(
  user_email: string
): Promise<Order | undefined> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .select("*")
    .eq("user_email", user_email)
    .eq("status", "paid")
    .order("created_at", { ascending: true })
    .limit(1)
    .single();

  if (error) {
    return undefined;
  }

  return data;
}

export async function updateOrderStatus(
  order_no: string,
  status: string,
  paid_at: string,
  paid_email: string,
  paid_detail: string
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .update(await attachOrderLanguage({ status, paid_at, paid_detail, paid_email }))
    .eq("order_no", order_no);

  if (error) {
    throw error;
  }

  return data;
}

export async function updateOrderSession(
  order_no: string,
  stripe_session_id: string,
  order_detail: string,
  payment_provider: "stripe" | "paypal" = "stripe"
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .update(await attachOrderLanguage({ stripe_session_id, order_detail, payment_provider }))
    .eq("order_no", order_no);

  if (error) {
    throw error;
  }

  return data;
}

export async function updateOrderStripeSubscriptionLink(
  order_no: string,
  sub_id: string,
  provider_transaction_id?: string,
  provider_event_id?: string,
) {
  const updateData: Partial<Order> = {
    sub_id,
    payment_provider: "stripe",
    order_type: "subscription_initial",
    subscription_status: "active",
    cancel_at_period_end: false,
  };
  if (provider_transaction_id) {
    updateData.provider_transaction_id = provider_transaction_id;
  }
  if (provider_event_id) {
    updateData.provider_event_id = provider_event_id;
  }

  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update(await attachOrderLanguage(updateData))
    .eq("order_no", order_no);

  if (error) throw error;
  return data;
}

export async function updateOrderPayPalSession(
  order_no: string,
  paypal_order_id: string,
  order_detail: string
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .update(await attachOrderLanguage({
      payment_provider: "paypal",
      paypal_order_id,
      paypal_status: "CREATED",
      order_detail,
    }))
    .eq("order_no", order_no);

  if (error) throw error;
  return data;
}

export async function updateOrderPayPalSubscription(
  order_no: string,
  sub_id: string,
  paypal_status: string,
  order_detail: string
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .update(await attachOrderLanguage({
      payment_provider: "paypal",
      sub_id,
      paypal_status,
      order_detail,
    }))
    .eq("order_no", order_no);

  if (error) throw error;
  return data;
}

export async function updateOrderPayPalSubscriptionSession(
  order_no: string,
  session: {
    subscriptionId: string;
    status: string;
    planId: string;
    planKey: string;
    catalogVersion: number;
    orderDetail: string;
  }
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .update(await attachOrderLanguage({
      payment_provider: "paypal",
      sub_id: session.subscriptionId,
      paypal_status: session.status,
      paypal_plan_id: session.planId,
      paypal_plan_key: session.planKey,
      paypal_catalog_version: session.catalogVersion,
      order_detail: session.orderDetail,
    }))
    .eq("order_no", order_no);

  if (error) throw error;
  return data;
}

export async function updateOrderPayPalCapture(
  order_no: string,
  paypal_capture_id: string,
  paypal_status: string,
  paid_email: string,
  paid_detail: string
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .update(await attachOrderLanguage({
      paypal_capture_id,
      paypal_status,
      paypal_payer_email: paid_email,
      paid_email,
      paid_detail,
    }))
    .eq("order_no", order_no);

  if (error) throw error;
  return data;
}

export async function updateOrderDodoSession({
  orderNo,
  sessionId,
  orderDetail,
}: {
  orderNo: string;
  sessionId: string;
  orderDetail: string;
}) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update(
      await attachOrderLanguage({
        payment_provider: "dodo",
        dodo_checkout_session_id: sessionId,
        dodo_status: "checkout_created",
        order_detail: orderDetail,
      }),
    )
    .eq("order_no", orderNo);
  if (error) throw error;
  return data;
}

export async function findOrderByDodoPaymentId(dodo_payment_id: string) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .select("*")
    .eq("dodo_payment_id", dodo_payment_id)
    .maybeSingle();
  return error ? undefined : (data as Order | undefined);
}

export async function updateOrderDodoPayment({
  orderNo,
  paymentId,
  status,
  paidAt,
  paidEmail,
  paidDetail,
  providerEventId,
}: {
  orderNo: string;
  paymentId: string;
  status: string;
  paidAt: string;
  paidEmail: string;
  paidDetail: string;
  providerEventId: string;
}) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update(
      await attachOrderLanguage({
        status: "paid",
        payment_provider: "dodo",
        dodo_payment_id: paymentId,
        dodo_status: status,
        provider_transaction_id: paymentId,
        provider_event_id: providerEventId,
        paid_at: paidAt,
        paid_email: paidEmail,
        paid_detail: paidDetail,
      }),
    )
    .eq("order_no", orderNo)
    .select("*")
    .single();
  if (error) throw error;
  return data as Order;
}

export async function updateOrderDodoStatusByOrderNo(
  orderNo: string,
  dodoStatus: string,
  paidDetail?: string,
) {
  const update: Partial<Order> = { dodo_status: dodoStatus };
  if (paidDetail) update.paid_detail = paidDetail;
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update(await attachOrderLanguage(update))
    .eq("order_no", orderNo)
    .select("*")
    .single();
  if (error) throw error;
  return data as Order;
}

export async function updateOrderAnywaySession({ orderNo, productId, paymentLinkId, orderDetail }: { orderNo: string; productId: string; paymentLinkId?: string; orderDetail: string }) {
  const { data, error } = await getSupabaseClient().from(getTableName("orders")).update(await attachOrderLanguage({ payment_provider: "anyway", anyway_product_id: productId || null, anyway_payment_link_id: paymentLinkId || null, anyway_status: "checkout_created", order_detail: orderDetail })).eq("order_no", orderNo).select("*").single();
  if (error) throw error;
  return data as Order;
}

export async function updateOrderWaffoSession(
  orderNo: string,
  sessionId: string,
  orderDetail: string,
) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update(await attachOrderLanguage({
      payment_provider: "waffo",
      waffo_checkout_session_id: sessionId,
      order_detail: orderDetail,
    }))
    .eq("order_no", orderNo)
    .select("*")
    .single();
  if (error) throw error;
  return data as Order;
}

export async function updateOrderWhopSession(
  orderNo: string,
  sessionId: string,
  orderDetail: string,
) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update(await attachOrderLanguage({
      payment_provider: "whop",
      provider_transaction_id: sessionId,
      order_detail: orderDetail,
    }))
    .eq("order_no", orderNo)
    .select("*")
    .single();
  if (error) throw error;
  return data as Order;
}

export async function updateOrderWhopPayment(
  orderNo: string,
  update: {
    providerTransactionId?: string;
    providerEventId: string;
    whopMembershipId?: string;
    status?: string;
    paidAt?: string;
    paidEmail?: string;
    paidDetail: string;
    subscriptionStatus?: Order["subscription_status"];
    subTimes?: number;
  },
) {
  const values: Partial<Order> = {
    payment_provider: "whop",
    provider_event_id: update.providerEventId,
    paid_detail: update.paidDetail,
  };
  if (update.providerTransactionId) {
    values.provider_transaction_id = update.providerTransactionId;
  }
  if (update.whopMembershipId) values.sub_id = update.whopMembershipId;
  if (update.status) values.status = update.status;
  if (update.paidAt) values.paid_at = update.paidAt;
  if (update.paidEmail !== undefined) values.paid_email = update.paidEmail;
  if (update.subscriptionStatus) {
    values.subscription_status = update.subscriptionStatus;
  }
  if (update.subTimes !== undefined) values.sub_times = update.subTimes;

  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update(await attachOrderLanguage(values))
    .eq("order_no", orderNo)
    .select("*")
    .single();
  if (error) throw error;
  return data as Order;
}

export async function updateOrderFromAnyway(orderNo: string, update: Partial<Order>) {
  const { data, error } = await getSupabaseClient().from(getTableName("orders")).update(await attachOrderLanguage(update)).eq("order_no", orderNo).select("*").single();
  if (error) throw error;
  return data as Order;
}

export async function claimOrderPaidFromAnywayAtomically(
  orderNo: string,
  update: Partial<Order>,
): Promise<Order | undefined> {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update(await attachOrderLanguage(update))
    .eq("order_no", orderNo)
    .neq("status", "paid")
    .neq("status", "refunded")
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return (data as Order | null) || undefined;
}

export async function findOrderByCheckoutAttemptId(
  user_uuid: string,
  checkout_attempt_id: string,
): Promise<Order | undefined> {
  const supabase = getSupabaseClient();
  const { data: exact, error: exactError } = await supabase
    .from(getTableName("orders"))
    .select("*")
    .eq("user_uuid", user_uuid)
    .eq("checkout_attempt_id", checkout_attempt_id)
    .limit(1)
    .maybeSingle();

  if (!exactError && exact) return exact as Order;

  // Compatibility for orders created before checkout_attempt_id was promoted
  // from order_detail into its own uniquely indexed column.
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .select("*")
    .eq("user_uuid", user_uuid)
    .like("order_detail", `%${checkout_attempt_id}%`)
    .order("created_at", { ascending: true })
    .limit(10);

  if (error || !data) return undefined;

  const matches = data.filter((order) => {
    if (!order.order_detail) return false;
    try {
      const detail = JSON.parse(order.order_detail);
      return detail?.checkout_attempt_id === checkout_attempt_id;
    } catch {
      return false;
    }
  });

  return matches.find(
    (order) => {
      const paymentOrder = order as Order & {
        paypal_order_id?: string;
      };
      return Boolean(
        paymentOrder.stripe_session_id ||
        paymentOrder.paypal_order_id ||
        paymentOrder.dodo_checkout_session_id ||
        paymentOrder.clink_session_id ||
        paymentOrder.sub_id
      );
    },
  ) || matches[0];
}

export async function findOrderByProviderTransactionId(
  provider_transaction_id: string,
): Promise<Order | undefined> {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .select("*")
    .eq("provider_transaction_id", provider_transaction_id)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data || undefined;
}

export async function findOrderByPayPalOrderId(paypal_order_id: string) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .select("*")
    .eq("paypal_order_id", paypal_order_id)
    .maybeSingle();
  return error ? undefined : (data as Order | undefined);
}

export async function findOrderBySubId(sub_id: string) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .select("*")
    .eq("sub_id", sub_id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return error ? undefined : (data as Order | undefined);
}

export async function findInitialSubscriptionOrder(
  sub_id: string,
  payment_provider: NonNullable<Order["payment_provider"]>,
) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .select("*")
    .eq("sub_id", sub_id)
    .eq("payment_provider", payment_provider)
    .neq("order_type", "subscription_renewal")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return error ? undefined : (data as Order | undefined);
}

export async function updateOrderPayPalStatusBySubId(
  sub_id: string,
  paypal_status: string,
  paid_detail?: string,
) {
  const order = await findOrderBySubId(sub_id);
  if (!order) return undefined;
  const updateData: Record<string, string> = { paypal_status };
  if (paid_detail) updateData.paid_detail = paid_detail;
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update(await attachOrderLanguage(updateData))
    .eq("order_no", order.order_no);
  if (error) throw error;
  return data;
}

export async function updateOrderSubscriptionLifecycleByOrderNo(
  order_no: string,
  update: Partial<SubscriptionLifecycleUpdate>,
) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("orders"))
    .update(await attachOrderLanguage(update))
    .eq("order_no", order_no)
    .select("*")
    .single();
  if (error) throw error;
  return data as Order;
}

export async function updateLatestOrderSubscriptionLifecycle(
  sub_id: string,
  update: Partial<SubscriptionLifecycleUpdate>,
) {
  const order = await findOrderBySubId(sub_id);
  if (!order) return undefined;
  return updateOrderSubscriptionLifecycleByOrderNo(order.order_no, update);
}

export async function updateOrderSubscription(
  order_no: string,
  sub_id: string,
  sub_interval_count: number,
  sub_cycle_anchor: number,
  sub_period_end: number,
  sub_period_start: number,
  status: string,
  paid_at: string,
  sub_times: number,
  paid_email: string,
  paid_detail: string
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .update(await attachOrderLanguage({
      sub_id,
      sub_interval_count,
      sub_cycle_anchor,
      sub_period_end,
      sub_period_start,
      status,
      paid_at,
      sub_times,
      paid_email,
      paid_detail,
    }))
    .eq("order_no", order_no);

  if (error) {
    throw error;
  }

  return data;
}

export async function getOrdersByUserUuid(
  user_uuid: string
): Promise<Order[] | undefined> {
  const now = new Date().toISOString();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .select("*")
    .eq("user_uuid", user_uuid)
    .eq("status", "paid")
    .order("created_at", { ascending: false });
  // .gte("expired_at", now);

  if (error) {
    return undefined;
  }

  return data;
}

export async function getOrdersByUserEmail(
  user_email: string
): Promise<Order[] | undefined> {
  const now = new Date().toISOString();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .select("*")
    .eq("user_email", user_email)
    .eq("status", "paid")
    .order("created_at", { ascending: false });
  // .gte("expired_at", now);

  if (error) {
    return undefined;
  }

  return data;
}

export async function getOrdersByPaidEmail(
  paid_email: string
): Promise<Order[] | undefined> {
  const now = new Date().toISOString();
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .select("*")
    .eq("paid_email", paid_email)
    .eq("status", "paid")
    .order("created_at", { ascending: false });
  // .gte("expired_at", now);

  if (error) {
    return undefined;
  }

  return data;
}

export async function getPaiedOrders(
  page: number,
  limit: number
): Promise<Order[] | undefined> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("orders"))
    .select("*")
    .eq("status", "paid")
    .order("created_at", { ascending: false })
    .range((page - 1) * limit, page * limit);

  if (error) {
    return undefined;
  }

  return data;
}
