import { locales } from "@/i18n/locale";

export const PHASE_ONE_PUBLIC_PATHS = [
  "/",
  "/ai-background-remover",
  "/ai-object-remover",
  "/ai-photo-upscaler",
  "/ai-photo-enhancer",
  "/pricing",
  "/about",
  "/contact",
  "/privacy-policy",
  "/terms-of-service",
  "/refund-policy",
  "/cookie-policy",
] as const;

const PHASE_ONE_INFRASTRUCTURE_PREFIXES = [
  "/admin",
  "/auth",
  "/cookie-settings",
  "/create",
  "/i",
  "/my-credits",
  "/my-images",
  "/my-orders",
  "/my-subscription",
  "/my-videos",
  "/pay-success",
  "/s",
] as const;

export const GONE_LEGACY_PREFIXES = [] as const;

const NON_PUBLIC_LOCALE_PREFIXES = new Set([
  "ar",
  "de",
  "es",
  "fr",
  "it",
  "ja",
  "ko",
  "nl",
  "pt",
  "ru",
  "tr",
  "zh",
  "zh-hant",
]);

const publicPaths = new Set<string>(PHASE_ONE_PUBLIC_PATHS);

export function stripSupportedLocale(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  if (segments[0] && locales.includes(segments[0] as (typeof locales)[number])) {
    segments.shift();
  }
  return `/${segments.join("/")}`.replace(/\/$/, "") || "/";
}

export function isPhaseOnePublicPath(pathname: string) {
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  return publicPaths.has(normalizedPath);
}

export function isInfrastructurePath(pathname: string) {
  const normalizedPath = stripSupportedLocale(pathname);
  return PHASE_ONE_INFRASTRUCTURE_PREFIXES.some(
    (prefix) =>
      normalizedPath === prefix || normalizedPath.startsWith(`${prefix}/`),
  );
}

export function isGoneLegacyPath(pathname: string) {
  const firstSegment = pathname.split("/").filter(Boolean)[0]?.toLowerCase();
  if (firstSegment && NON_PUBLIC_LOCALE_PREFIXES.has(firstSegment)) {
    return true;
  }
  return false;
}

export function isPhaseOneHiddenMarketingPath(pathname: string) {
  return isGoneLegacyPath(pathname);
}
