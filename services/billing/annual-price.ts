import type Stripe from "stripe";
import { getPaymentProduct } from "@/lib/payment/catalog";

// Same server-owned catalog as Checkout. Stripe IDs never come from the browser.
export async function resolveAnnualPrice(stripe: Stripe, livemode: boolean) {
  const plan = getPaymentProduct("starter_yearly")!;
  const lookup = `phototea_${plan.product_id}_${plan.currency}_${plan.amount}_${plan.credits}_v1`;
  const find = async () =>
    (await stripe.prices.list({ lookup_keys: [lookup], limit: 1 })).data[0];
  let price = await find();
  if (!price) {
    try {
      price = await stripe.prices.create(
        {
          currency: plan.currency,
          unit_amount: plan.amount,
          recurring: {
            interval: "year",
            interval_count: 1,
            usage_type: "licensed",
          },
          product_data: {
            name: `AffinityStudio ${plan.product_name}`,
            metadata: { project: "phototea" },
          },
          lookup_key: lookup,
          metadata: { project: "phototea", credits: String(plan.credits) },
        },
        { idempotencyKey: `phototea:price:${lookup}` },
      );
    } catch (error) {
      // Another request may have created it, or the response may have been lost.
      price = await find();
      if (!price) throw error;
    }
  }
  if (
    !price.active ||
    price.livemode !== livemode ||
    price.currency !== plan.currency ||
    price.unit_amount !== plan.amount ||
    price.recurring?.interval !== "year" ||
    price.recurring.interval_count !== 1 ||
    price.recurring.usage_type !== "licensed" ||
    price.billing_scheme !== "per_unit" ||
    price.transform_quantity ||
    price.metadata.project !== "phototea" ||
    price.metadata.credits !== String(plan.credits)
  )
    throw new Error("INVALID_TARGET_PRICE");
  return price;
}
