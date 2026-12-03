export type LocalCheckoutCountry = "IN" | "BR" | "ID";

const LOCAL_CHECKOUT_COUNTRIES = new Set<LocalCheckoutCountry>([
  "IN",
  "BR",
  "ID",
]);

export function normalizeCheckoutCountry(value?: string | null) {
  const normalized = value?.trim().toUpperCase();
  return normalized && /^[A-Z]{2}$/.test(normalized) && normalized !== "XX"
    ? normalized
    : undefined;
}

export function resolveCheckoutCountry(
  headers: Headers,
  storedCountry?: string | null,
) {
  return (
    normalizeCheckoutCountry(headers.get("cf-ipcountry")) ||
    normalizeCheckoutCountry(headers.get("x-vercel-ip-country")) ||
    normalizeCheckoutCountry(storedCountry)
  );
}

export function usesLocalizedCheckout(country?: string | null) {
  const normalized = normalizeCheckoutCountry(country);
  return Boolean(
    normalized &&
      LOCAL_CHECKOUT_COUNTRIES.has(normalized as LocalCheckoutCountry),
  );
}

export function stripeAdaptivePricing(country?: string | null) {
  return usesLocalizedCheckout(country)
    ? ({ adaptive_pricing: { enabled: true } } as const)
    : {};
}

export type DodoPaymentMethod =
  | "credit" | "debit" | "apple_pay" | "google_pay"
  | "upi_intent" | "pix" | "ideal" | "bancontact_card" | "eps"
  | "blik" | "multibanco" | "kakao_pay" | "naver_pay" | "payco"
  | "gcash" | "touch_n_go" | "ali_pay_hk" | "fps";

type DodoCountry = LocalCheckoutCountry | "BD" | "NL" | "BE" | "AT"
  | "PL" | "PT" | "KR" | "PH" | "MY" | "HK";
type DodoCurrency = "USD" | "INR" | "BRL" | "IDR" | "BDT" | "EUR"
  | "PLN" | "KRW" | "PHP" | "MYR" | "HKD";
type DodoRegionalCheckout = {
  billingCurrency: DodoCurrency;
  billingAddress?: { country: DodoCountry };
  forceLanguage?: string;
  paymentMethods?: DodoPaymentMethod[];
  minimalAddress?: boolean;
  adaptiveCurrency?: boolean;
};
type DodoRegionPolicy = {
  currency: DodoCurrency;
  language?: string;
  subscription?: DodoPaymentMethod[];
  oneTime?: DodoPaymentMethod[];
};

const CARDS: DodoPaymentMethod[] = ["credit", "debit"];
const CARDS_AND_WALLETS: DodoPaymentMethod[] = [
  ...CARDS, "apple_pay", "google_pay",
];

// Ported from Flow AI Video's local-payment-policy and dodo-regional-checkout.
// Dodo still filters requested methods by merchant eligibility and device.
// Keep one-time-only methods out of monthly and annual subscriptions.
const DODO_REGIONAL_CHECKOUTS: Record<DodoCountry, DodoRegionPolicy> = {
  IN: { currency: "INR", language: "en",
    subscription: ["upi_intent", ...CARDS], oneTime: ["upi_intent", ...CARDS] },
  BR: { currency: "BRL", language: "pt",
    subscription: ["pix", ...CARDS], oneTime: ["pix", ...CARDS] },
  // No verified QRIS, GoPay, DANA or virtual-account rail for this integration.
  ID: { currency: "IDR", language: "id",
    subscription: CARDS_AND_WALLETS, oneTime: CARDS_AND_WALLETS },
  // Let Dodo select eligible methods; do not invent a Bangladesh wallet code.
  BD: { currency: "BDT", language: "en" },
  NL: { currency: "EUR", language: "nl",
    subscription: CARDS_AND_WALLETS, oneTime: ["ideal", ...CARDS_AND_WALLETS] },
  BE: { currency: "EUR",
    subscription: CARDS_AND_WALLETS, oneTime: ["bancontact_card", ...CARDS_AND_WALLETS] },
  AT: { currency: "EUR", language: "de",
    subscription: CARDS_AND_WALLETS, oneTime: ["eps", ...CARDS_AND_WALLETS] },
  PL: { currency: "PLN", language: "pl",
    subscription: CARDS_AND_WALLETS, oneTime: ["blik", ...CARDS_AND_WALLETS] },
  PT: { currency: "EUR", language: "pt",
    subscription: CARDS_AND_WALLETS, oneTime: ["multibanco", ...CARDS_AND_WALLETS] },
  KR: { currency: "KRW", language: "ko",
    subscription: ["kakao_pay", "naver_pay", ...CARDS_AND_WALLETS],
    oneTime: ["kakao_pay", "naver_pay", "payco", ...CARDS_AND_WALLETS] },
  PH: { currency: "PHP", language: "en",
    subscription: CARDS_AND_WALLETS, oneTime: ["gcash", ...CARDS_AND_WALLETS] },
  MY: { currency: "MYR", language: "en",
    subscription: CARDS_AND_WALLETS, oneTime: ["touch_n_go", ...CARDS_AND_WALLETS] },
  HK: { currency: "HKD",
    subscription: CARDS_AND_WALLETS, oneTime: ["ali_pay_hk", "fps", ...CARDS_AND_WALLETS] },
};

export function resolveDodoRegionalCheckout(
  country?: string | null,
  interval = "month",
): DodoRegionalCheckout {
  const normalized = normalizeCheckoutCountry(country);
  if (!normalized || !Object.prototype.hasOwnProperty.call(DODO_REGIONAL_CHECKOUTS, normalized)) {
    return { billingCurrency: "USD" };
  }
  const policy = DODO_REGIONAL_CHECKOUTS[normalized as DodoCountry];
  const methods = interval === "one-time" ? policy.oneTime : policy.subscription;
  return {
    billingCurrency: policy.currency,
    billingAddress: { country: normalized as DodoCountry },
    forceLanguage: policy.language,
    paymentMethods: methods ? [...methods] : undefined,
    minimalAddress: true,
    adaptiveCurrency: true,
  };
}
