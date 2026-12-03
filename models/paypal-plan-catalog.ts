import catalog from "@/data/paypal-plan-catalog.json";
import { getSupabaseClient, getTableName } from "@/models/db";
import { getPaymentProduct } from "@/lib/payment/catalog";

type ManifestPlan = (typeof catalog.plans)[number];

export type FixedPayPalPlan = {
  paypal_mode: "sandbox" | "live";
  plan_key: string;
  catalog_version: number;
  business_product_id: string;
  price_tier: number | null;
  amount: number;
  credits: number;
  currency: string;
  billing_interval: "WEEK" | "MONTH" | "YEAR";
  interval_count: number;
  paypal_product_id: string;
  paypal_plan_id: string;
  paypal_plan_status: string;
  enabled: boolean;
};

function getManifestPlan(productId: string): ManifestPlan {
  const product = getPaymentProduct(productId);
  if (!product || product.interval === "one-time") {
    throw new Error("invalid subscription product");
  }

  const definition = catalog.plans.find((plan) => plan.productId === product.product_id);
  if (!definition) throw new Error("subscription_temporarily_unavailable");

  const expectedInterval = product.interval === "month" ? "MONTH" : "YEAR";
  if (
    definition.amount !== product.amount ||
    definition.credits !== product.credits ||
    definition.currency !== product.currency ||
    definition.interval !== expectedInterval
  ) {
    throw new Error("subscription_catalog_manifest_mismatch");
  }

  return definition;
}

export async function getFixedPayPalPlan(productId: string): Promise<FixedPayPalPlan> {
  const definition = getManifestPlan(productId);
  const paypalMode = process.env.PAYPAL_MODE === "live" ? "live" : "sandbox";
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("paypal_plan_catalog"))
    .select("*")
    .eq("paypal_mode", paypalMode)
    .eq("plan_key", definition.planKey)
    .eq("enabled", true)
    .maybeSingle();

  if (error || !data) throw new Error("subscription_temporarily_unavailable");

  const row = data as FixedPayPalPlan;
  const matches =
    row.catalog_version === catalog.catalogVersion &&
    row.business_product_id === definition.productId &&
    row.price_tier === definition.priceTier &&
    row.amount === definition.amount &&
    row.credits === definition.credits &&
    row.currency.toLowerCase() === definition.currency &&
    row.billing_interval === definition.interval &&
    row.interval_count === definition.intervalCount &&
    row.paypal_plan_status === "ACTIVE" &&
    Boolean(row.paypal_product_id) &&
    Boolean(row.paypal_plan_id);

  if (!matches) throw new Error("subscription_catalog_mismatch");
  return row;
}
