import { Pathnames } from "next-intl/routing";

export const locales = [
  "en",
  "fr",
  "de",
  "es",
  "pt",
  "it",
  "nl",
  "pl",
  "sv",
  "da",
  "tr",
  "ru",
  "ja",
  "ko",
  "ar",
] as const;

export type AppLocale = (typeof locales)[number];

export const localeNames: Record<string, string> = {
  en: "English",
  fr: "Français",
  de: "Deutsch",
  es: "Español",
  pt: "Português",
  it: "Italiano",
  nl: "Nederlands",
  pl: "Polski",
  sv: "Svenska",
  da: "Dansk",
  tr: "Türkçe",
  ru: "Русский",
  ja: "日本語",
  ko: "한국어",
  ar: "العربية",
};

export const rtlLocales = new Set<string>(["ar"]);

export function isSupportedLocale(value: string | undefined | null): value is AppLocale {
  if (!value) return false;
  return (locales as readonly string[]).includes(value.toLowerCase());
}

export function normalizeLocale(value: string | undefined | null): AppLocale {
  if (!value) return "en";
  const lowered = value.toLowerCase();
  return isSupportedLocale(lowered) ? lowered : "en";
}

export function isRtlLocale(locale: string | undefined | null): boolean {
  if (!locale) return false;
  return rtlLocales.has(locale.toLowerCase());
}

/**
 * Localize an internal path while preserving English root paths 100% byte-for-byte.
 * - locale === "en" -> returns href untouched (e.g. "/", "/pricing/", "/#studio")
 * - locale !== "en" -> prefixes "/<locale>" cleanly (e.g. "/fr/", "/fr/pricing/", "/fr/#studio")
 */
export function localizePath(locale: string | undefined | null, href: string): string {
  const safeLocale = normalizeLocale(locale);
  if (safeLocale === "en") return href;
  if (!href || href.startsWith("http://") || href.startsWith("https://") || href.startsWith("mailto:")) {
    return href;
  }
  if (href === "/") return `/${safeLocale}/`;
  if (href.startsWith("/#")) return `/${safeLocale}${href}`;
  if (href.startsWith("#")) return href;
  const normalized = href.startsWith("/") ? href : `/${href}`;
  // Avoid double-prefixing if href already starts with /<locale>/
  const firstSeg = normalized.split("/").filter(Boolean)[0]?.toLowerCase();
  if (firstSeg && isSupportedLocale(firstSeg)) {
    return normalized;
  }
  return `/${safeLocale}${normalized}`;
}

export const defaultLocale = "en";
export const localePrefix = "as-needed";
export const localeDetection = false;

export const pathnames = {
  "/": "/",
  "/ai-background-remover": "/ai-background-remover",
  "/ai-object-remover": "/ai-object-remover",
  "/ai-photo-upscaler": "/ai-photo-upscaler",
  "/ai-photo-enhancer": "/ai-photo-enhancer",
  "/ai-product-photography": "/ai-product-photography",
  "/ai-vector-generator": "/ai-vector-generator",
  "/pricing": "/pricing",
  "/about": "/about",
  "/contact": "/contact",
  "/create": "/create",
  "/s/[shareId]": "/s/[shareId]",
  "/my-credits": "/my-credits",
  "/my-images": "/my-images",
  "/my-orders": "/my-orders",
  "/my-subscription": "/my-subscription",
  "/my-videos": "/my-videos",
  "/cookie-settings": "/cookie-settings",
  "/privacy-policy": "/privacy-policy",
  "/terms-of-service": "/terms-of-service",
  "/refund-policy": "/refund-policy",
  "/cookie-policy": "/cookie-policy",
} satisfies Pathnames<typeof locales>;
