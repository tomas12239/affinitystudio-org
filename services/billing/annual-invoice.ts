import type Stripe from "stripe";
import { getTableName } from "@/models/db";
import { resolveInvoicePlan, stripeId } from "@/lib/billing/annual-policy";
import { billingDb, latestChange } from "./annual-store";
export function invoiceSubscription(invoice: Stripe.Invoice) {
  const modern = invoice as unknown as {
    parent?: { subscription_details?: { subscription?: unknown } };
  };
  return (
    stripeId(invoice.subscription) ||
    stripeId(modern.parent?.subscription_details?.subscription)
  );
}
export async function fulfillAnnualInvoice(
  stripe: Stripe,
  invoice: Stripe.Invoice,
  eventId: string,
) {
  const subId = invoiceSubscription(invoice);
  if (!subId || invoice.status !== "paid") return;
  const c = await latestChange(subId);
  if (!c) return; // Scope: only subscriptions explicitly enrolled in this feature.
  if (invoice.billing_reason === "subscription_create" && c.mode !== "purchase")
    return;
  if (
    c.mode === "immediate" &&
    invoice.billing_reason === "subscription_update" &&
    !c.invoice_id
  ) {
    // The provider response may still be in flight. Retry after it is bound.
    throw new Error("UPGRADE_INVOICE_NOT_LINKED");
  }
  const lines: Stripe.InvoiceLineItem[] = [];
  for await (const line of stripe.invoices.listLineItems(invoice.id, {
    limit: 100,
  })) {
    lines.push(line);
    if (lines.length > 100) throw new Error("UNSUPPORTED_LINES");
  }
  const { plan, start, end } = resolveInvoicePlan(invoice, lines, c);
  const { error } = await billingDb().rpc(
    getTableName("fulfill_annual_invoice"),
    {
      p_change_id: c.id,
      p_invoice_id: invoice.id,
      p_event_id: eventId,
      p_price_id: plan.price_id,
      p_amount_paid: invoice.amount_paid,
      p_currency: invoice.currency,
      p_start: start,
      p_end: end,
      p_paid_at: new Date(
        (invoice.status_transitions.paid_at || invoice.created) * 1000,
      ).toISOString(),
    },
  );
  if (error) throw error;
}
