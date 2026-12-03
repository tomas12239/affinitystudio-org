import {
  latestChange,
  getChange,
  saveChange,
  withBillingLock,
} from "./annual-store";
import { billingStripe, configureAnnual, releaseAnnual } from "./annual-change";
import { fulfillAnnualInvoice } from "./annual-invoice";
import {
  matchesAnnualSchedule,
  type AnnualChange,
} from "@/lib/billing/annual-policy";

// Event-driven recovery, also run when the owner refreshes Billing. No Cron required.
export async function reconcileAnnualSubscription(subscriptionId: string) {
  const scanned = await latestChange(subscriptionId);
  if (!scanned) return;
  try {
    await withBillingLock(`user:${scanned.user_uuid}`, async () => {
      // The scan may predate a user cancellation or a paid webhook.
      let c = await getChange(scanned.id);
      if (!c || c.state === "quoted") return;
      const stripe = billingStripe();
      if (c.mode === "purchase" && c.invoice_id) {
        const initial = await stripe.invoices.retrieve(c.invoice_id);
        await fulfillAnnualInvoice(stripe, initial, `reconcile:${initial.id}`);
      }
      if (c.mode === "immediate") {
        const { submitImmediate, syncImmediate } =
          await import("./annual-immediate");
        if (c.state === "submitting") await submitImmediate(c);
        else if (c.state === "awaiting_payment") await syncImmediate(c);
      } else if (c.state === "submitting") await configureAnnual(c);
      if (c.state === "cancel_requested") await releaseAnnual(c);
      c = (await getChange(scanned.id))!;
      if (c.state === "scheduled" && c.schedule_id) {
        const schedule = await stripe.subscriptionSchedules.retrieve(
          c.schedule_id,
        );
        const sub = await stripe.subscriptions.retrieve(c.subscription_id);
        if (
          schedule.metadata?.annual_change_id !== c.id ||
          (schedule.status === "active" &&
            !matchesAnnualSchedule(schedule, c)) ||
          (["released", "canceled", "aborted"].includes(schedule.status) &&
            sub.items.data[0]?.price.id !== c.to_plan.price_id)
        ) {
          await saveChange(c.id, { state: "review" });
        }
      }
      // Only recent invoices; repeated polling is harmless because receipt.invoice_id is unique.
      // No quoted-period history is backfilled by enabling the feature.
      const since = Math.floor(
        Date.parse((c as AnnualChange & { created_at: string }).created_at) /
          1000,
      );
      for await (const invoice of stripe.invoices.list({
        subscription: c.subscription_id,
        status: "paid",
        created: { gte: since },
        limit: 100,
      })) {
        await fulfillAnnualInvoice(stripe, invoice, `reconcile:${invoice.id}`);
      }
    });
  } catch (error) {
    console.error("annual reconcile needs attention", {
      changeId: scanned.id,
      message: error instanceof Error ? error.message : "unknown",
    });
    throw error;
  }
}
