export const PUBLIC_PAYMENT_PROVIDER_POLICY = {
  stripe: false,
  paypal: false,
  dodo: false,
  anyway: false,
  waffo: false,
  whop: process.env.NEXT_PUBLIC_WHOP_ENABLED === "true",
} as const;

export type PublicPaymentProvider = keyof typeof PUBLIC_PAYMENT_PROVIDER_POLICY;

export function isPublicPaymentProviderEnabled(
  provider: PublicPaymentProvider,
) {
  return PUBLIC_PAYMENT_PROVIDER_POLICY[provider];
}
