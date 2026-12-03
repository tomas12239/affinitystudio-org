import catalogMap from "./clink-catalog-map.mjs";

export type ClinkBillingInterval = "month" | "year" | "one-time";
export type ResolvedClinkProduct = { productId:string; priceId:string; productKey:string; productName:string; amountMinor:number; amountMajor:number; currency:string; credits:number; interval:ClinkBillingInterval; validMonths:number|null };
type CatalogMapping={products:Record<string,{productId:string;prices:Record<string,{priceId:string;amount:number;currency:string;type:string}>}>};
const PRODUCT_SPECS={
  "starter_monthly": {
    "catalogProduct": "starter_plan",
    "name": "Basic Monthly",
    "amountMinor": 2990,
    "credits": 1100,
    "interval": "month",
    "validMonths": 1
  },
  "starter_yearly": {
    "catalogProduct": "starter_plan",
    "name": "Basic Yearly",
    "amountMinor": 28680,
    "credits": 13200,
    "interval": "year",
    "validMonths": 12
  },
  "pro_monthly": {
    "catalogProduct": "professional_plan",
    "name": "Professional Monthly",
    "amountMinor": 7990,
    "credits": 3500,
    "interval": "month",
    "validMonths": 1
  },
  "pro_yearly": {
    "catalogProduct": "professional_plan",
    "name": "Professional Yearly",
    "amountMinor": 67080,
    "credits": 42000,
    "interval": "year",
    "validMonths": 12
  },
  "business_monthly": {
    "catalogProduct": "business_plan",
    "name": "Enterprise Monthly",
    "amountMinor": 19990,
    "credits": 10000,
    "interval": "month",
    "validMonths": 1
  },
  "business_yearly": {
    "catalogProduct": "business_plan",
    "name": "Enterprise Yearly",
    "amountMinor": 143880,
    "credits": 120000,
    "interval": "year",
    "validMonths": 12
  },
  "starter_pack": {
    "catalogProduct": "starter_pack",
    "name": "AffinityStudio Starter Pack",
    "amountMinor": 4990,
    "credits": 1500,
    "interval": "one-time",
    "validMonths": null
  },
  "growth_pack": {
    "catalogProduct": "growth_pack",
    "name": "AffinityStudio Growth Pack",
    "amountMinor": 9990,
    "credits": 3500,
    "interval": "one-time",
    "validMonths": null
  },
  "professional_pack": {
    "catalogProduct": "professional_pack",
    "name": "AffinityStudio Professional Pack",
    "amountMinor": 19990,
    "credits": 8000,
    "interval": "one-time",
    "validMonths": null
  },
  "business_pack": {
    "catalogProduct": "business_pack",
    "name": "AffinityStudio Business Pack",
    "amountMinor": 39990,
    "credits": 18000,
    "interval": "one-time",
    "validMonths": null
  }
} as const;
export function resolveClinkProduct(value:unknown):ResolvedClinkProduct {
 if(typeof value!=="string" || !(value in PRODUCT_SPECS)) throw new Error("Unknown Clink product");
 const productKey=value as keyof typeof PRODUCT_SPECS,spec=PRODUCT_SPECS[productKey],mapping=catalogMap as CatalogMapping,mappedProduct=mapping.products[spec.catalogProduct],mappedPrice=mappedProduct?.prices?.[productKey],amountMajor=spec.amountMinor/100;
 if(!mappedProduct?.productId||!mappedPrice?.priceId||mappedPrice.currency!=="USD"||mappedPrice.amount!==amountMajor) throw new Error("Clink catalog mapping is missing or stale");
 return {productId:mappedProduct.productId,priceId:mappedPrice.priceId,productKey,productName:spec.name,amountMinor:spec.amountMinor,amountMajor,currency:"USD",credits:spec.credits,interval:spec.interval,validMonths:spec.validMonths};
}
