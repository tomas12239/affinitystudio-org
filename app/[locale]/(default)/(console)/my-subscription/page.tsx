import AnnualSwitch from "@/components/subscription/annual-switch";
import { AnnualUpsellCard } from "@/components/subscription/annual-upsell";
import { redirect } from "next/navigation";

import SubscriptionManager from "@/components/subscription/subscription-manager";
import { getSubscriptionCopy } from "@/i18n/subscription";
import { getSubscriptionForUser } from "@/services/subscription";
import { getUserEmail, getUserUuid } from "@/services/user";

export default async function MySubscriptionPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const userUuid = await getUserUuid();
  const userEmail = await getUserEmail();

  if (!userUuid) {
    redirect("/auth/signin");
  }

  const [copy, subscription] = await Promise.all([
    getSubscriptionCopy(locale),
    getSubscriptionForUser({ userUuid, userEmail }),
  ]);

  return (
    <div className="space-y-6">
    <SubscriptionManager
      copy={copy}
      locale={locale}
      subscription={subscription}
    />
    {subscription?.provider === "stripe" && subscription.subscriptionId ? <AnnualSwitch subscriptionId={subscription.subscriptionId} locale={locale} monthly={subscription.interval === "month"} /> : <AnnualUpsellCard placement="hero" />}
    </div>
  );
}
