export const CREDIT_BILLING_CONTEXT = {
  DEFAULT: "default",
  HOME_SEEDANCE2: "home_seedance2",
} as const;

export function normalizeBillingContext(value: unknown) {
  return value === CREDIT_BILLING_CONTEXT.HOME_SEEDANCE2
    ? CREDIT_BILLING_CONTEXT.HOME_SEEDANCE2
    : CREDIT_BILLING_CONTEXT.DEFAULT;
}
