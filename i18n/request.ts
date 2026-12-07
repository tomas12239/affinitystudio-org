import { getRequestConfig } from "next-intl/server";
import { normalizeLocale, type AppLocale } from "./locale";
import { routing } from "./routing";
import { loadLocaleAssetJson } from "@/lib/i18n-asset-loader";
import enMessages from "./messages/en.json";

async function loadMainMessages(locale: AppLocale) {
  if (locale === "en") {
    return enMessages;
  }
  const localized = await loadLocaleAssetJson<typeof enMessages>(
    `${locale}.json`,
  );
  return localized ?? enMessages;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const safeLocale =
    requested && (routing.locales as readonly string[]).includes(requested)
      ? normalizeLocale(requested)
      : "en";

  try {
    const messages = await loadMainMessages(safeLocale);
    return {
      locale: safeLocale,
      messages,
    };
  } catch {
    return {
      locale: "en",
      messages: enMessages,
    };
  }
});
