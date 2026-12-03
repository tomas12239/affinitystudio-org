import englishMessages from "@/i18n/messages/subscription/en.json";

export type SubscriptionCopy = typeof englishMessages;

export async function getSubscriptionCopy(
  locale?: string,
): Promise<SubscriptionCopy> {
  const normalizedLocale = locale?.toLowerCase() || "en";

  if (normalizedLocale === "en") {
    return englishMessages;
  }

  try {
    return (
      await import(`@/i18n/messages/subscription/${normalizedLocale}.json`)
    ).default as SubscriptionCopy;
  } catch {
    return englishMessages;
  }
}
