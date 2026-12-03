export type PaymentProduct = {
  product_id: string;
  product_name: string;
  amount: number;
  currency: "usd";
  credits: number;
  valid_months: number | null;
  interval: "month" | "year" | "one-time";
};

export const PRICING_ESTIMATE_CREDITS_PER_IMAGE = 10;

export function getPricingOutputEstimates(credits: number) {
  return {
    images: Math.floor(credits / PRICING_ESTIMATE_CREDITS_PER_IMAGE),
  };
}

export const PAYMENT_PRODUCTS: PaymentProduct[] = [
  { product_id: "starter_monthly", product_name: "Basic Monthly", amount: 990, currency: "usd", credits: 300, valid_months: 1, interval: "month" },
  { product_id: "pro_monthly", product_name: "Pro Monthly", amount: 1990, currency: "usd", credits: 1000, valid_months: 1, interval: "month" },
  { product_id: "business_monthly", product_name: "Studio Monthly", amount: 3990, currency: "usd", credits: 3000, valid_months: 1, interval: "month" },
  { product_id: "starter_yearly", product_name: "Basic Yearly", amount: 5940, currency: "usd", credits: 3600, valid_months: 12, interval: "year" },
  { product_id: "pro_yearly", product_name: "Pro Yearly", amount: 11940, currency: "usd", credits: 12000, valid_months: 12, interval: "year" },
  { product_id: "business_yearly", product_name: "Studio Yearly", amount: 23940, currency: "usd", credits: 36000, valid_months: 12, interval: "year" },
  { product_id: "starter_pack", product_name: "Starter Pass", amount: 499, currency: "usd", credits: 150, valid_months: null, interval: "one-time" },
  { product_id: "growth_pack", product_name: "Creator Pack", amount: 1290, currency: "usd", credits: 500, valid_months: null, interval: "one-time" },
  { product_id: "professional_pack", product_name: "Pro Pack", amount: 2990, currency: "usd", credits: 1500, valid_months: null, interval: "one-time" },
  { product_id: "business_pack", product_name: "Studio Pack", amount: 6990, currency: "usd", credits: 5000, valid_months: null, interval: "one-time" },
];

export function getPayPalProduct(productId: string, interval: PaymentProduct["interval"]) {
  return PAYMENT_PRODUCTS.find((product) => product.product_id === productId && product.interval === interval);
}

export function getPaymentProduct(productId: string) {
  return PAYMENT_PRODUCTS.find((product) => product.product_id === productId);
}
