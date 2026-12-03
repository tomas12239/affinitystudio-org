export const PUBLIC_PAYMENT_PROVIDER_POLICY = {
  stripe: true,
  paypal: true,
  dodo: true,
  anyway: true,
  waffo: true,
} as const;

export type PublicPaymentProvider = keyof typeof PUBLIC_PAYMENT_PROVIDER_POLICY;

export function isPublicPaymentProviderEnabled(
  provider: PublicPaymentProvider,
) {
  return PUBLIC_PAYMENT_PROVIDER_POLICY[provider];
}
