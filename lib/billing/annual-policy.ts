import type Stripe from "stripe";

export type PlanSnapshot = {
  product_id: string;
  product_name: string;
  amount: number;
  currency: string;
  credits: number;
  interval: "month" | "year";
  valid_months: number;
  price_id: string;
};
export type AnnualChange = {
  id: string;
  user_uuid: string;
  subscription_id: string;
  anchor_order_no: string;
  from_plan: PlanSnapshot;
  to_plan: PlanSnapshot;
  effective_at: number;
  expires_at: string;
  fingerprint: string;
  schedule_id: string | null;
  mode?: "period_end" | "immediate" | "purchase";
  invoice_id?: string | null;
  payment_url?: string | null;
  state:
    | "awaiting_payment"
    | "expired"
    | "quoted"
    | "submitting"
    | "scheduled"
    | "cancel_requested"
    | "cancelled"
    | "applied"
    | "review";
};
export function stripeId(value: unknown): string {
  return typeof value === "string"
    ? value
    : (value as { id?: string } | null)?.id || "";
}
export function currentPeriod(sub: Stripe.Subscription) {
  const item = sub.items.data[0] as Stripe.SubscriptionItem & {
    current_period_start?: number;
    current_period_end?: number;
  };
  return {
    start: item?.current_period_start ?? sub.current_period_start,
    end: item?.current_period_end ?? sub.current_period_end,
  };
}
export function assertSimpleMonthly(
  sub: Stripe.Subscription,
  plan: PlanSnapshot,
  now: number,
) {
  const item = sub.items.data[0];
  if (
    sub.status !== "active" ||
    sub.collection_method !== "charge_automatically" ||
    sub.cancel_at_period_end ||
    sub.cancel_at ||
    sub.pending_update ||
    sub.trial_end ||
    sub.items.data.length !== 1 ||
    item.quantity !== 1 ||
    sub.currency !== "usd" ||
    sub.discount ||
    sub.discounts?.length ||
    item.discounts?.length ||
    sub.automatic_tax?.enabled ||
    sub.default_tax_rates?.length ||
    item.tax_rates?.length ||
    sub.billing_thresholds ||
    item.billing_thresholds ||
    sub.pending_invoice_item_interval ||
    sub.pause_collection ||
    sub.transfer_data ||
    sub.application_fee_percent ||
    sub.on_behalf_of ||
    item.price.billing_scheme !== "per_unit" ||
    item.price.recurring?.usage_type !== "licensed" ||
    item.price.recurring?.interval !== "month" ||
    item.price.recurring.interval_count !== 1 ||
    item.price.unit_amount !== plan.amount ||
    item.price.id !== plan.price_id ||
    plan.product_id !== "starter_monthly" ||
    currentPeriod(sub).end <= now + 300
  ) {
    throw new Error("NOT_ELIGIBLE");
  }
}
export function subscriptionFingerprint(sub: Stripe.Subscription) {
  return JSON.stringify({
    price: sub.items.data.map((i) => [i.id, i.price.id, i.quantity]),
    period: currentPeriod(sub),
    status: sub.status,
    cancel: sub.cancel_at_period_end,
    discounts: sub.discounts,
    tax: sub.automatic_tax,
    defaultTax: sub.default_tax_rates,
    customer: stripeId(sub.customer),
    payment: stripeId(sub.default_payment_method),
  });
}
// Resolve from the invoice's own lines, never the subscription's current price.
export function resolveInvoicePlan(
  invoice: Stripe.Invoice,
  lines: Stripe.InvoiceLineItem[],
  change: AnnualChange,
) {
  if (
    invoice.status !== "paid" ||
    ![
      "subscription_cycle",
      "subscription_update",
      ...(change.mode === "purchase" ? ["subscription_create"] : []),
    ].includes(invoice.billing_reason || "")
  ) {
    throw new Error("UNSUPPORTED_INVOICE");
  }
  const recurring = lines.filter((line) => {
    const modern = line as unknown as {
      parent?: { subscription_item_details?: { proration?: boolean } };
    };
    if (line.proration || modern.parent?.subscription_item_details?.proration)
      throw new Error("UNSUPPORTED_PRORATION");
    return (
      line.type === "subscription" ||
      Boolean(modern.parent?.subscription_item_details)
    );
  });
  if (
    recurring.length !== 1 ||
    recurring[0].quantity !== 1 ||
    lines.length !== 1
  )
    throw new Error("UNSUPPORTED_LINES");
  const line = recurring[0];
  const modern = line as unknown as {
    pricing?: { price_details?: { price?: string } };
  };
  const priceId = stripeId(line.price) || modern.pricing?.price_details?.price;
  const plan = [change.from_plan, change.to_plan].find(
    (p) => p.price_id === priceId,
  );
  if (
    !plan ||
    (change.mode === "immediate" &&
      invoice.billing_reason === "subscription_update" &&
      change.invoice_id !== invoice.id) ||
    (change.mode === "purchase" &&
      invoice.billing_reason === "subscription_create" &&
      change.invoice_id !== invoice.id) ||
    invoice.currency !== plan.currency ||
    line.period.end <= line.period.start
  )
    throw new Error("UNKNOWN_PRICE");
  if (
    plan.interval === "year" &&
    (line.period.start < change.effective_at ||
      ["quoted", "cancelled", "expired"].includes(change.state))
  ) {
    throw new Error("UNEXPECTED_ANNUAL_INVOICE");
  }
  if (
    plan.interval === "month" &&
    line.period.start >= change.effective_at &&
    !["cancelled", "expired", "quoted"].includes(change.state)
  ) {
    throw new Error("UNEXPECTED_MONTHLY_INVOICE");
  }
  if (
    invoice.billing_reason === "subscription_update" &&
    plan.interval !== "year"
  )
    throw new Error("UNEXPECTED_UPDATE");
  return { plan, start: line.period.start, end: line.period.end };
}

// A matching price alone is insufficient: an external edit may add a second item,
// change quantity, add a discount, or cancel the subscription at the end.
export function matchesAnnualSchedule(
  schedule: Stripe.SubscriptionSchedule,
  change: AnnualChange,
): boolean {
  if (schedule.end_behavior !== "release" || schedule.phases.length !== 2)
    return false;
  const [current, next] = schedule.phases;
  return (
    current.end_date === change.effective_at &&
    next.start_date === change.effective_at &&
    [current, next].every(
      (phase) =>
        phase.items.length === 1 &&
        phase.items[0].quantity === 1 &&
        !phase.discounts?.length &&
        !phase.default_tax_rates?.length &&
        !phase.automatic_tax?.enabled &&
        !phase.items[0].discounts?.length &&
        !phase.items[0].tax_rates?.length &&
        phase.proration_behavior === "none",
    ) &&
    stripeId(current.items[0].price) === change.from_plan.price_id &&
    stripeId(next.items[0].price) === change.to_plan.price_id
  );
}
