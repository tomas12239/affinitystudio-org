import englishMessages from "@/i18n/messages/subscription/en.json";
import { normalizeLocale } from "@/i18n/locale";
import { loadLocaleAssetJson } from "@/lib/i18n-asset-loader";

export type SubscriptionCopy = typeof englishMessages;

export async function getSubscriptionCopy(
  locale?: string,
): Promise<SubscriptionCopy> {
  const safeLocale = normalizeLocale(locale);

  if (safeLocale === "en") {
    return englishMessages;
  }

  const localized = await loadLocaleAssetJson<SubscriptionCopy>(
    `subscription/${safeLocale}.json`,
  );
  return localized ?? englishMessages;
}
