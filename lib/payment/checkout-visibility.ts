// Public checkout entry visibility is intentionally separate from provider
// availability. Hidden providers keep their checkout, webhook, and historical
// order code intact while Whop powers live Affinity Studio checkout.
export const PAYMENT_ENTRY_VISIBILITY = {
  stripe: false,
  paypal: false,
  clink: false,
  dodo: false,
  anyway: false,
  whop: process.env.NEXT_PUBLIC_WHOP_ENABLED !== "false",
} as const;

export type PaymentEntryProvider = keyof typeof PAYMENT_ENTRY_VISIBILITY;

export function isPaymentEntryVisible(provider: PaymentEntryProvider) {
  return PAYMENT_ENTRY_VISIBILITY[provider];
}

export const PAYPAL_ENTRY_VISIBLE = PAYMENT_ENTRY_VISIBILITY.paypal;
