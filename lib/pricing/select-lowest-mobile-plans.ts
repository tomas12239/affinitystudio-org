export type MobilePricingProduct = {
  product_id: string;
  product_name: string;
  amount: number;
  currency: string;
  credits: number;
  valid_months: number | null;
  interval: string;
  is_free?: boolean;
  enabled?: boolean;
  available?: boolean;
  eligible?: boolean;
};

type PricingCatalog = {
  monthly?: readonly MobilePricingProduct[];
  yearly?: readonly MobilePricingProduct[];
  weekly?: readonly MobilePricingProduct[];
  "one-time"?: readonly MobilePricingProduct[];
};

function lowestPayable(products: readonly MobilePricingProduct[] = []) {
  return products
    .filter(
      (product) =>
        product.amount > 0 &&
        !product.is_free &&
        product.enabled !== false &&
        product.available !== false &&
        product.eligible !== false,
    )
    .reduce<MobilePricingProduct | undefined>(
      (lowest, product) =>
        !lowest || product.amount < lowest.amount ? product : lowest,
      undefined,
    );
}

export function selectLowestMobilePricingPlans(catalog: PricingCatalog) {
  const monthly =
    lowestPayable(catalog.monthly) ??
    lowestPayable([...(catalog.weekly ?? []), ...(catalog.yearly ?? [])]);

  if (!monthly) {
    throw new Error("No payable recurring plan is configured");
  }

  return {
    monthly,
    oneTime: lowestPayable(catalog["one-time"]),
  };
}
