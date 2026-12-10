import type Stripe from "stripe";
import type { Order } from "@/types/order";
import { getTableName } from "@/models/db";
import { getPaymentProduct } from "@/lib/payment/catalog";
import {
  stripeId,
  type AnnualChange,
  type PlanSnapshot,
} from "@/lib/billing/annual-policy";
import { billingDb } from "./annual-store";
import { billingStripe } from "./annual-change";
import { fulfillAnnualInvoice } from "./annual-invoice";

export const annualPurchasePolicy = "immediate_annual_v1";
// Both webhook and success return use this entry; database receipt arbitrates races.
export async function fulfillAnnualPurchase(
  session: Stripe.Checkout.Session,
  order: Order,
  eventId?: string,
) {
  const stripe = billingStripe();
  const catalog = getPaymentProduct("starter_yearly")!;
  const verified = await stripe.checkout.sessions.retrieve(session.id);
  if (
    verified.payment_status !== "paid" ||
    verified.metadata?.order_no !== order.order_no ||
    verified.metadata?.user_uuid !== order.user_uuid ||
    verified.metadata?.billing_policy !== annualPurchasePolicy ||
    order.product_id !== "starter_yearly" ||
    order.interval !== "year" ||
    order.credits !== catalog.credits ||
    ((order.status === "created" || order.status === "deleted") && order.amount !== catalog.amount) ||
    order.currency !== catalog.currency ||
    !["created", "deleted", "paid"].includes(order.status)
  )
    throw new Error("INVALID_ANNUAL_PURCHASE");
  const subId = stripeId(verified.subscription),
    invoiceId = stripeId(verified.invoice);
  if (!subId || !invoiceId) throw new Error("MISSING_SUBSCRIPTION_INVOICE");
  const sub = await stripe.subscriptions.retrieve(subId);
  const invoice = await stripe.invoices.retrieve(invoiceId);
  const price = sub.items.data[0]?.price;
  if (
    sub.items.data.length !== 1 ||
    sub.items.data[0].quantity !== 1 ||
    price?.unit_amount !== catalog.amount ||
    price.currency !== catalog.currency ||
    price.recurring?.interval !== "year" ||
    price.recurring.interval_count !== 1 ||
    stripeId(invoice.subscription) !== subId ||
    stripeId(sub.customer) !== stripeId(verified.customer) ||
    stripeId(invoice.customer) !== stripeId(verified.customer) ||
    invoice.billing_reason !== "subscription_create" ||
    invoice.status !== "paid" ||
    verified.amount_total !== invoice.amount_paid
  )
    throw new Error("INVALID_ANNUAL_INVOICE");
  const plan = { ...catalog, price_id: price.id } as PlanSnapshot;
  const db = billingDb();
  const { error: linkError } = await db
    .from(getTableName("orders"))
    .update({ sub_id: subId, provider_transaction_id: invoiceId })
    .eq("order_no", order.order_no)
    .eq("user_uuid", order.user_uuid);
  if (linkError) throw linkError;
  const change: AnnualChange = {
    id: crypto.randomUUID(),
    user_uuid: order.user_uuid,
    subscription_id: subId,
    anchor_order_no: order.order_no,
    from_plan: plan,
    to_plan: plan,
    mode: "purchase",
    invoice_id: invoiceId,
    effective_at: 0,
    expires_at: new Date().toISOString(),
    fingerprint: "checkout",
    schedule_id: null,
    state: "applied",
  };
  const { error } = await db
    .from(getTableName("annual_changes"))
    .insert(change);
  if (error && error.code !== "23505") throw error;
  // The unique purchase anchor makes concurrent enrollment idempotent.
  await fulfillAnnualInvoice(
    stripe,
    invoice,
    eventId || `checkout:${session.id}`,
  );
}
