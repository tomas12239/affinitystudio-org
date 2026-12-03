import type Stripe from "stripe";

type StripePeriodFields = {
  current_period_start?: number | null;
  current_period_end?: number | null;
};

export function getStripeSubscriptionPeriod(
  subscription: Stripe.Subscription,
) {
  const legacySubscription = subscription as Stripe.Subscription &
    StripePeriodFields;
  const firstItem = subscription.items?.data?.[0] as
    | (Stripe.SubscriptionItem & StripePeriodFields)
    | undefined;

  return {
    currentPeriodStart:
      firstItem?.current_period_start ??
      legacySubscription.current_period_start ??
      null,
    currentPeriodEnd:
      (subscription.cancel_at_period_end ? subscription.cancel_at : null) ??
      firstItem?.current_period_end ??
      legacySubscription.current_period_end ??
      null,
  };
}
