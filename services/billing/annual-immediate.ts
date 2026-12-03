import type Stripe from "stripe";
import type { AnnualChange } from "@/lib/billing/annual-policy";
import { stripeId, subscriptionFingerprint } from "@/lib/billing/annual-policy";
import { billingStripe } from "./annual-change";
import { getChange, saveChange } from "./annual-store";
import { fulfillAnnualInvoice } from "./annual-invoice";

// Caller holds the owner's billing lock. A persisted change is the payment attempt.
export async function submitImmediate(c: AnnualChange) {
  if (c.invoice_id) return syncImmediate(c);
  const stripe = billingStripe();
  const sub = await stripe.subscriptions.retrieve(c.subscription_id);
  // Recover a lost response without relying on Stripe's 24h idempotency retention.
  const invoices = await stripe.invoices.list({
    subscription: sub.id,
    limit: 100,
  });
  const matches = invoices.data.filter(
    (i) => i.metadata?.annual_change_id === c.id,
  );
  if (matches.length > 1) throw new Error("INVOICE_CONFLICT");
  if (matches[0]) return bindAndSync(c, matches[0]);
  if (Date.now() - Date.parse(c.expires_at) > 22 * 3600000) {
    await saveChange(c.id, { state: "review" });
    return;
  }
  // Retry the exact same update after an unknown response. Do not change parameters.
  // The subscription metadata cannot be passed with pending updates on older APIs.
  if (
    !sub.pending_update &&
    sub.items.data[0]?.price.id !== c.to_plan.price_id &&
    subscriptionFingerprint(sub) !== c.fingerprint
  )
    throw new Error("SUBSCRIPTION_CHANGED");
  const updated = await stripe.subscriptions.update(
    sub.id,
    {
      items: [
        { id: sub.items.data[0].id, price: c.to_plan.price_id, quantity: 1 },
      ],
      billing_cycle_anchor: "now",
      proration_behavior: "none",
      payment_behavior: "pending_if_incomplete",
      expand: ["latest_invoice"],
    },
    { idempotencyKey: `phototea:annual-immediate:${c.id}` },
  );
  const invoiceId = stripeId(updated.latest_invoice);
  if (!invoiceId) throw new Error("MISSING_UPGRADE_INVOICE");
  const invoice = await stripe.invoices.retrieve(invoiceId);
  if (invoice.billing_reason !== "subscription_update")
    throw new Error("INVOICE_CONFLICT");
  await stripe.invoices.update(invoice.id, {
    metadata: { annual_change_id: c.id },
  });
  await bindAndSync(c, invoice);
}
async function bindAndSync(c: AnnualChange, invoice: Stripe.Invoice) {
  await saveChange(c.id, { invoice_id: invoice.id, state: "awaiting_payment" });
  await syncImmediate({
    ...c,
    invoice_id: invoice.id,
    state: "awaiting_payment",
  });
}
export async function syncImmediate(c: AnnualChange) {
  if (!c.invoice_id) throw new Error("RECONCILIATION_REQUIRED");
  const stripe = billingStripe();
  const invoice = await stripe.invoices.retrieve(c.invoice_id);
  if (
    stripeId(invoice.subscription) !== c.subscription_id ||
    invoice.billing_reason !== "subscription_update"
  )
    throw new Error("INVOICE_CONFLICT");
  if (invoice.status === "paid") {
    await fulfillAnnualInvoice(stripe, invoice, `reconcile:${invoice.id}`);
  } else if (invoice.status === "void") {
    await saveChange(c.id, { state: "expired", payment_url: null });
  } else {
    await saveChange(c.id, {
      state: "awaiting_payment",
      payment_url: invoice.hosted_invoice_url || null,
    });
  }
}
export async function cancelImmediate(c: AnnualChange) {
  if (["cancelled", "expired"].includes(c.state)) return;
  if (!["awaiting_payment", "submitting"].includes(c.state))
    throw new Error("CHANGE_IN_PROGRESS");
  if (!c.invoice_id) {
    await submitImmediate(c);
    c = (await getChange(c.id))!;
  }
  if (!c.invoice_id || c.state === "applied")
    throw new Error("SWITCH_ALREADY_STARTED");
  const stripe = billingStripe();
  const invoice = await stripe.invoices.retrieve(c.invoice_id);
  if (invoice.status === "paid") {
    await syncImmediate(c);
    throw new Error("SWITCH_ALREADY_STARTED");
  }
  if (invoice.status !== "void")
    await stripe.invoices.voidInvoice(
      invoice.id,
      {},
      { idempotencyKey: `phototea:annual-void:${c.id}` },
    );
  const sub = await stripe.subscriptions.retrieve(c.subscription_id);
  if (
    sub.pending_update ||
    sub.items.data[0]?.price.id !== c.from_plan.price_id
  )
    throw new Error("RECONCILIATION_REQUIRED");
  await saveChange(c.id, { state: "cancelled", payment_url: null });
}
