import { resolveAnnualPrice } from "./annual-price";
import Stripe from "stripe";
import { getTableName } from "@/models/db";
import { getPaymentProduct } from "@/lib/payment/catalog";
import {
  assertSimpleMonthly,
  currentPeriod,
  stripeId,
  subscriptionFingerprint,
  matchesAnnualSchedule,
  type AnnualChange,
  type PlanSnapshot,
} from "@/lib/billing/annual-policy";
import {
  billingDb,
  getChange,
  latestChange,
  saveChange,
  withBillingLock,
} from "./annual-store";
import type { Order } from "@/types/order";

export function billingStripe() {
  if (!process.env.STRIPE_PRIVATE_KEY) throw new Error("STRIPE_NOT_CONFIGURED");
  return new Stripe(process.env.STRIPE_PRIVATE_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
    timeout: 20000,
    maxNetworkRetries: 1,
  });
}
export const annualEnabled = () =>
  process.env.STRIPE_ANNUAL_SWITCH_ENABLED === "true";
export const annualStorageReady = () =>
  process.env.STRIPE_ANNUAL_STORAGE_READY === "true";

async function ownedAnchor(user: string, subId: string): Promise<Order> {
  const { data, error } = await billingDb()
    .from(getTableName("orders"))
    .select("*")
    .eq("user_uuid", user)
    .eq("sub_id", subId)
    .eq("status", "paid")
    .eq("payment_provider", "stripe")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("NOT_FOUND");
  return data;
}
export async function guardBilling(stripe: Stripe, sub: Stripe.Subscription) {
  const [open, uncollectible, pending, drafts, customer] = await Promise.all([
    stripe.invoices.list({ subscription: sub.id, status: "open", limit: 1 }),
    stripe.invoices.list({
      subscription: sub.id,
      status: "uncollectible",
      limit: 1,
    }),
    stripe.invoiceItems.list({
      customer: stripeId(sub.customer),
      pending: true,
      limit: 1,
    }),
    stripe.invoices.list({ subscription: sub.id, status: "draft", limit: 1 }),
    stripe.customers.retrieve(stripeId(sub.customer)),
  ]);
  if (
    customer.deleted ||
    customer.discount ||
    customer.balance !== 0 ||
    open.data.length ||
    uncollectible.data.length ||
    pending.data.length ||
    drafts.data.length
  )
    throw new Error("NOT_ELIGIBLE");
}
export async function previewAnnual(user: string, subscriptionId: string) {
  if (!annualEnabled() || !annualStorageReady())
    throw new Error("FEATURE_DISABLED");
  const order = await ownedAnchor(user, subscriptionId);
  return withBillingLock(`user:${user}`, async () => {
    const prior = await latestChange(subscriptionId);
    if (prior && !["cancelled", "expired"].includes(prior.state))
      throw new Error("CHANGE_IN_PROGRESS");
    if (order.product_id !== "starter_monthly") throw new Error("NOT_ELIGIBLE");
    const stripe = billingStripe();
    const { data: userOrders, error: userError } = await billingDb()
      .from(getTableName("orders"))
      .select("sub_id")
      .eq("user_uuid", user)
      .eq("status", "paid")
      .in("interval", ["month", "year"]);
    if (userError) throw userError;
    // Ambiguous multi-subscription histories require review, including different Stripe customers.
    if (
      new Set((userOrders || []).map((o) => o.sub_id).filter(Boolean)).size !==
      1
    )
      throw new Error("NOT_ELIGIBLE");
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    if (sub.schedule) throw new Error("NOT_ELIGIBLE");
    const from = {
      ...getPaymentProduct("starter_monthly")!,
      price_id: sub.items.data[0]?.price.id,
    } as PlanSnapshot;
    assertSimpleMonthly(sub, from, Math.floor(Date.now() / 1000));
    if (
      order.amount !== from.amount ||
      order.credits !== from.credits ||
      order.currency !== from.currency
    )
      throw new Error("NOT_ELIGIBLE");
    await guardBilling(stripe, sub);
    // Multiple active subscriptions are never silently consolidated.
    const active = await stripe.subscriptions.list({
      customer: stripeId(sub.customer),
      status: "all",
      limit: 100,
    });
    if (
      active.has_more ||
      active.data.filter(
        (s) => !["canceled", "incomplete_expired"].includes(s.status),
      ).length !== 1
    )
      throw new Error("NOT_ELIGIBLE");
    const price = await resolveAnnualPrice(stripe, sub.livemode);
    const to = {
      ...getPaymentProduct("starter_yearly")!,
      price_id: price.id,
    } as PlanSnapshot;
    const change = {
      id: crypto.randomUUID(),
      user_uuid: user,
      subscription_id: sub.id,
      anchor_order_no: order.order_no,
      from_plan: from,
      to_plan: to,
      effective_at: Math.floor(Date.now() / 1000),
      mode: "immediate",
      expires_at: new Date(Date.now() + 600000).toISOString(),
      fingerprint: subscriptionFingerprint(sub),
      state: "quoted",
      schedule_id: null,
    } satisfies AnnualChange;
    const { error } = await billingDb()
      .from(getTableName("annual_changes"))
      .insert(change);
    if (error) throw error;
    return publicChange(change);
  });
}
export function publicChange(c: AnnualChange) {
  return {
    id: c.id,
    state: c.state,
    effectiveAt: new Date(c.effective_at * 1000).toISOString(),
    expiresAt: c.expires_at,
    mode: c.mode || "period_end",
    paymentUrl: c.state === "awaiting_payment" ? c.payment_url || null : null,
    dueToday:
      c.mode === "immediate" || c.mode === "purchase" ? c.to_plan.amount : 0,
    annualAmount: c.to_plan.amount,
    monthlyAmount: c.from_plan.amount,
    currency: c.to_plan.currency,
    annualCredits: c.to_plan.credits,
    savings: c.from_plan.amount * 12 - c.to_plan.amount,
  };
}
async function ownChange(user: string, id: string) {
  const c = await getChange(id);
  if (!c || c.user_uuid !== user) throw new Error("NOT_FOUND");
  await ownedAnchor(user, c.subscription_id);
  return c;
}
export async function getAnnualState(user: string, subId: string) {
  await ownedAnchor(user, subId);
  // Resume only already-authorized changes; ownership is checked before recovery.
  const { reconcileAnnualSubscription } = await import("./annual-reconcile");
  await reconcileAnnualSubscription(subId);
  const change = await latestChange(subId);
  return {
    enabled: annualEnabled(),
    change: change ? publicChange(change) : null,
  };
}
export async function confirmAnnual(user: string, id: string) {
  const owned = await ownChange(user, id);
  return withBillingLock(`user:${user}`, async () => {
    const c = (await getChange(id))!;
    if (c.mode === "immediate" && c.state === "awaiting_payment") {
      const { syncImmediate } = await import("./annual-immediate");
      await syncImmediate(c);
      return publicChange((await getChange(id))!);
    }
    if (c.state === "scheduled" || c.state === "applied")
      return publicChange(c);
    if (!["quoted", "submitting"].includes(c.state))
      throw new Error("CHANGE_IN_PROGRESS");
    if (c.state === "quoted") {
      if (!annualEnabled()) throw new Error("FEATURE_DISABLED");
      if (Date.parse(c.expires_at) < Date.now())
        throw new Error("QUOTE_EXPIRED");
      const stripe = billingStripe();
      const sub = await stripe.subscriptions.retrieve(c.subscription_id);
      assertSimpleMonthly(sub, c.from_plan, Math.floor(Date.now() / 1000));
      if (sub.schedule || subscriptionFingerprint(sub) !== c.fingerprint)
        throw new Error("QUOTE_EXPIRED");
      await guardBilling(stripe, sub);
      await saveChange(c.id, { state: "submitting" });
      c.state = "submitting";
    }
    if (c.mode === "immediate") {
      const { submitImmediate } = await import("./annual-immediate");
      await submitImmediate(c);
    } else await configureAnnual(c);
    return publicChange((await getChange(id))!);
  });
}
// Caller holds the subscription lock. Never create a new schedule after an unknown result.
export async function configureAnnual(c: AnnualChange) {
  const stripe = billingStripe();
  const sub = await stripe.subscriptions.retrieve(c.subscription_id);
  let scheduleId = c.schedule_id || stripeId(sub.schedule);
  if (!scheduleId) {
    if (Math.floor(Date.now() / 1000) >= c.effective_at - 300) {
      await saveChange(c.id, { state: "review" });
      return;
    }
    assertSimpleMonthly(sub, c.from_plan, Math.floor(Date.now() / 1000));
    if (subscriptionFingerprint(sub) !== c.fingerprint)
      throw new Error("SUBSCRIPTION_CHANGED");
    const created = await stripe.subscriptionSchedules.create(
      { from_subscription: sub.id },
      { idempotencyKey: `phototea-annual:${c.id}:create` },
    );
    scheduleId = created.id;
    await saveChange(c.id, { schedule_id: created.id });
    c.schedule_id = created.id;
  }
  let schedule = await stripe.subscriptionSchedules.retrieve(scheduleId);
  if (!c.schedule_id && schedule.metadata?.annual_change_id !== c.id) {
    // Replay the original create request to prove ownership after a lost response.
    if (Date.now() - Date.parse(c.expires_at) > 23 * 3600000)
      throw new Error("RECONCILIATION_REQUIRED");
    const recovered = await stripe.subscriptionSchedules.create(
      { from_subscription: sub.id },
      { idempotencyKey: `phototea-annual:${c.id}:create` },
    );
    if (recovered.id !== schedule.id) throw new Error("SCHEDULE_CONFLICT");
    schedule = recovered;
  }
  if (schedule.status !== "active") {
    await saveChange(c.id, { state: "review" });
    return;
  }
  if (
    (schedule.metadata?.annual_change_id &&
      schedule.metadata?.annual_change_id !== c.id) ||
    stripeId(schedule.subscription) !== sub.id
  )
    throw new Error("SCHEDULE_CONFLICT");
  await saveChange(c.id, { schedule_id: schedule.id });
  if (matchesAnnualSchedule(schedule, c)) {
    await saveChange(c.id, { state: "scheduled" });
    return;
  }
  if (
    schedule.status !== "active" ||
    currentPeriod(sub).end !== c.effective_at ||
    Math.floor(Date.now() / 1000) >= c.effective_at - 300 ||
    schedule.phases.length !== 1
  ) {
    await saveChange(c.id, { state: "review" });
    return;
  }
  assertSimpleMonthly(sub, c.from_plan, Math.floor(Date.now() / 1000));
  await guardBilling(stripe, sub);
  const phase = schedule.phases[0];
  await stripe.subscriptionSchedules.update(
    schedule.id,
    {
      metadata: { annual_change_id: c.id, project: "phototea" },
      end_behavior: "release",
      proration_behavior: "none",
      phases: [
        {
          start_date: phase.start_date,
          end_date: c.effective_at,
          metadata: phase.metadata || undefined,
          default_payment_method:
            stripeId(phase.default_payment_method) || undefined,
          collection_method: phase.collection_method || undefined,
          items: [{ price: c.from_plan.price_id, quantity: 1 }],
          proration_behavior: "none",
        },
        {
          start_date: c.effective_at,
          items: [{ price: c.to_plan.price_id, quantity: 1 }],
          iterations: 1,
          billing_cycle_anchor: "phase_start",
          proration_behavior: "none",
          metadata: { annual_change_id: c.id },
        },
      ],
    },
    { idempotencyKey: `phototea-annual:${c.id}:configure` },
  );
  await saveChange(c.id, { state: "scheduled" });
}
export async function cancelAnnual(user: string, id: string) {
  const c = await ownChange(user, id);
  return withBillingLock(`user:${user}`, async () => {
    await releaseAnnual((await getChange(id))!);
    return publicChange((await getChange(id))!);
  });
}
export async function releaseAnnual(c: AnnualChange) {
  if (c.mode === "immediate") {
    const { cancelImmediate } = await import("./annual-immediate");
    return cancelImmediate(c);
  }
  if (c.state === "cancelled") return;
  if (!["scheduled", "submitting", "cancel_requested"].includes(c.state))
    throw new Error("CHANGE_IN_PROGRESS");
  const stripe = billingStripe();
  const sub = await stripe.subscriptions.retrieve(c.subscription_id);
  const scheduleId = c.schedule_id || stripeId(sub.schedule);
  if (!scheduleId) throw new Error("RECONCILIATION_REQUIRED");
  const schedule = await stripe.subscriptionSchedules.retrieve(scheduleId);
  if (
    (schedule.metadata?.annual_change_id &&
      schedule.metadata.annual_change_id !== c.id) ||
    (!schedule.metadata?.annual_change_id && c.schedule_id !== schedule.id)
  )
    throw new Error("SCHEDULE_CONFLICT");
  const linkedSubscription =
    stripeId(schedule.subscription) || stripeId(schedule.released_subscription);
  if (linkedSubscription !== c.subscription_id)
    throw new Error("SCHEDULE_CONFLICT");
  if (
    schedule.status === "released" &&
    c.state === "cancel_requested" &&
    sub.items.data[0]?.price.id === c.from_plan.price_id
  ) {
    await saveChange(c.id, { state: "cancelled" });
    return;
  }
  if (
    Math.floor(Date.now() / 1000) >= c.effective_at - 300 ||
    sub.items.data[0]?.price.id !== c.from_plan.price_id
  )
    throw new Error("SWITCH_ALREADY_STARTED");
  await saveChange(c.id, {
    state: "cancel_requested",
    schedule_id: schedule.id,
  });
  if (schedule.status !== "released") {
    if (schedule.status !== "active") throw new Error("SCHEDULE_CONFLICT");
    await stripe.subscriptionSchedules.release(
      schedule.id,
      {},
      { idempotencyKey: `phototea-annual:${c.id}:release` },
    );
  }
  await saveChange(c.id, { state: "cancelled" });
}
