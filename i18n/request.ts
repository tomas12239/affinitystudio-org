import { getRequestConfig } from "next-intl/server";
import { normalizeLocale, type AppLocale } from "./locale";
import { routing } from "./routing";

async function loadMainMessages(locale: AppLocale) {
  switch (locale) {
    case "fr":
      return (await import("./messages/fr.json")).default;
    case "de":
      return (await import("./messages/de.json")).default;
    case "es":
      return (await import("./messages/es.json")).default;
    case "pt":
      return (await import("./messages/pt.json")).default;
    case "it":
      return (await import("./messages/it.json")).default;
    case "nl":
      return (await import("./messages/nl.json")).default;
    case "pl":
      return (await import("./messages/pl.json")).default;
    case "sv":
      return (await import("./messages/sv.json")).default;
    case "da":
      return (await import("./messages/da.json")).default;
    case "tr":
      return (await import("./messages/tr.json")).default;
    case "ru":
      return (await import("./messages/ru.json")).default;
    case "ja":
      return (await import("./messages/ja.json")).default;
    case "ko":
      return (await import("./messages/ko.json")).default;
    case "ar":
      return (await import("./messages/ar.json")).default;
    case "en":
    default:
      return (await import("./messages/en.json")).default;
  }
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
      messages: (await import("./messages/en.json")).default,
    };
  }
});
