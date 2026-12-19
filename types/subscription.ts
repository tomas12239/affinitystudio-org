export type SubscriptionProvider = "stripe" | "paypal" | "dodo" | "anyway" | "waffo" | "whop";
export type RetentionOfferType =
  | "next_renewal_discount"
  | "bonus_credits";

export type SubscriptionSummary = {
  subscriptionId: string;
  provider: SubscriptionProvider;
  planName: string;
  amount: number;
  currency: string;
  interval: string;
  creditsPerCycle: number;
  status: string;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  canCancel: boolean;
  retentionOfferType: RetentionOfferType;
  retentionOfferValue: number;
  retentionOfferClaimed: boolean;
};

export type CancellationReason =
  | "too_expensive"
  | "unused"
  | "missing_features"
  | "technical_issues"
  | "other";
