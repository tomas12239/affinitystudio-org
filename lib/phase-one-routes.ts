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

export const GONE_LEGACY_PREFIXES = [
  "/background-remover",
  "/watermark-remover",
  "/blog",
  "/brand-upgrade",
  "/changelog",
  "/creen-ai",
  "/deepai-image-generator",
  "/deevid-ai",
  "/digen-ai",
  "/directory-partners",
  "/dola-ai-video",
  "/domo-ai",
  "/dreamface-ai",
  "/dreamina-ai",
  "/flow-ai-video",
  "/gemini-ai-photo-editor",
  "/gemini-video-generator",
  "/gpt-image-2",
  "/gpt-image-3",
  "/hailuo-03",
  "/higgsfield-ai",
  "/how-to-use",
  "/jimeng-ai",
  "/kira-ai",
  "/kling-3-5",
  "/kling-4-0",
  "/leonardo-ai-image-generator",
  "/luma-dream-machine",
  "/lumina-ai",
  "/magic-light-ai",
  "/nano-banana",
  "/nano-banana-2-5",
  "/openart-ai",
  "/openmontage",
  "/picsart-photo-editor",
  "/pika-labs",
  "/pippit-ai",
  "/pixelle-video",
  "/pixverse-ai-video",
  "/posts",
  "/prompts",
  "/seedance-2-0",
  "/seedance-2-5",
  "/seedance-3-0",
  "/seedream-5-5",
  "/snapgen-ai",
  "/tools",
  "/toonbee-ai",
  "/upscale-media",
  "/upscayl",
  "/vibes-ai",
  "/video2x",
  "/vidu-ai",
  "/viewmax-ai",
  "/viggle-ai",
  "/vivago-ai-video",
  "/waifu2x",
] as const;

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
  const normalizedPath = stripSupportedLocale(pathname);
  return GONE_LEGACY_PREFIXES.some(
    (legacyPath) =>
      normalizedPath === legacyPath || normalizedPath.startsWith(`${legacyPath}/`),
  );
}

export function isPhaseOneHiddenMarketingPath(pathname: string) {
  return isGoneLegacyPath(pathname);
}
