import { normalizeLocale, type AppLocale } from "@/i18n/locale";
import type { ToolPageCopy } from "@/components/sites/affinity-studio/tool-page-shell";
import type { LegalPageCopy } from "@/components/sites/affinity-studio/legal-page-shell";
import type { IntlMessages } from "@/components/blocks/homepage-generator-tabs";

export type ToolSlug =
  | "ai-background-remover"
  | "ai-object-remover"
  | "ai-photo-upscaler"
  | "ai-photo-enhancer";

export type LegalDocSlug =
  | "privacy"
  | "terms"
  | "refund-policy"
  | "cookie-policy";

export type PricingPageCopy = {
  meta: { title: string; description: string };
  hero: { badge: string; h1: string; subtitle: string };
  guarantees: { title: string; description: string }[];
  ui?: {
    breadcrumbHome?: string;
    breadcrumbCurrent?: string;
    ledgerAriaLabel?: string;
    ledgerImageAlt?: string;
    guaranteesAriaLabel?: string;
  };
};

export type AboutPageCopy = {
  meta: { title: string; description: string };
  hero: { badge: string; h1: string; subtitle: string };
  glance: { label: string; value: string }[];
  sections: { heading: string; paragraphs: string[] }[];
  ui?: {
    breadcrumbHome?: string;
    breadcrumbCurrent?: string;
    heroImageAlt?: string;
    atAGlance?: string;
    ctaTitle?: string;
    ctaSubtitle?: string;
    ctaButton?: string;
  };
};

export type ContactPageCopy = {
  meta: { title: string; description: string };
  hero: { badge: string; h1: string; subtitle: string };
  email: string;
  hours: string;
  channels: {
    title: string;
    tag: string;
    description: string;
    actionHint: string;
  }[];
  checklistTitle: string;
  checklistItems: string[];
  ui?: {
    breadcrumbHome?: string;
    breadcrumbCurrent?: string;
    heroImageAlt?: string;
    channelsTitle?: string;
    quickLinksTitle?: string;
    quickLinksBody?: string;
    pricingLink?: string;
    refundLink?: string;
    privacyLink?: string;
    termsLink?: string;
  };
};

export type LegalSharedCopy = {
  lastUpdated: string;
  lastUpdatedLabel?: string;
  atAGlanceLabel: string;
  relatedTitle: string;
  needClarification?: string;
  breadcrumbHome?: string;
  breadcrumbBrand?: string;
  visualSummarySuffix?: string;
  supportEmail: string;
  links: { href: string; label: string }[];
};

async function safeLoad<T>(
  locale: string | undefined,
  loader: (loc: AppLocale) => Promise<{ default: T }>,
  fallback: () => Promise<{ default: T }>,
): Promise<T> {
  const safeLoc = normalizeLocale(locale);
  try {
    return (await loader(safeLoc)).default;
  } catch {
    return (await fallback()).default;
  }
}

export async function loadToolCopy(
  slug: ToolSlug,
  locale: string | undefined,
): Promise<ToolPageCopy> {
  switch (slug) {
    case "ai-background-remover":
      return safeLoad(
        locale,
        (loc) => import(`@/i18n/messages/tools/ai-background-remover/${loc}.json`),
        () => import("@/i18n/messages/tools/ai-background-remover/en.json"),
      );
    case "ai-object-remover":
      return safeLoad(
        locale,
        (loc) => import(`@/i18n/messages/tools/ai-object-remover/${loc}.json`),
        () => import("@/i18n/messages/tools/ai-object-remover/en.json"),
      );
    case "ai-photo-upscaler":
      return safeLoad(
        locale,
        (loc) => import(`@/i18n/messages/tools/ai-photo-upscaler/${loc}.json`),
        () => import("@/i18n/messages/tools/ai-photo-upscaler/en.json"),
      );
    case "ai-photo-enhancer":
      return safeLoad(
        locale,
        (loc) => import(`@/i18n/messages/tools/ai-photo-enhancer/${loc}.json`),
        () => import("@/i18n/messages/tools/ai-photo-enhancer/en.json"),
      );
  }
}

export async function loadPricingCopy(
  locale: string | undefined,
): Promise<PricingPageCopy> {
  return safeLoad(
    locale,
    (loc) => import(`@/i18n/messages/pricing/${loc}.json`),
    () => import("@/i18n/messages/pricing/en.json"),
  );
}

export async function loadAboutCopy(
  locale: string | undefined,
): Promise<AboutPageCopy> {
  return safeLoad(
    locale,
    (loc) => import(`@/i18n/messages/about/${loc}.json`),
    () => import("@/i18n/messages/about/en.json"),
  );
}

export async function loadContactCopy(
  locale: string | undefined,
): Promise<ContactPageCopy> {
  return safeLoad(
    locale,
    (loc) => import(`@/i18n/messages/contact/${loc}.json`),
    () => import("@/i18n/messages/contact/en.json"),
  );
}

export async function loadLegalShared(
  locale: string | undefined,
): Promise<LegalSharedCopy> {
  return safeLoad(
    locale,
    (loc) => import(`@/i18n/messages/legal/${loc}.json`),
    () => import("@/i18n/messages/legal/en.json"),
  );
}

export async function loadLegalDocCopy(
  doc: LegalDocSlug,
  locale: string | undefined,
): Promise<LegalPageCopy> {
  switch (doc) {
    case "privacy":
      return safeLoad(
        locale,
        (loc) => import(`@/i18n/messages/legal/privacy/${loc}.json`),
        () => import("@/i18n/messages/legal/privacy/en.json"),
      );
    case "terms":
      return safeLoad(
        locale,
        (loc) => import(`@/i18n/messages/legal/terms/${loc}.json`),
        () => import("@/i18n/messages/legal/terms/en.json"),
      );
    case "refund-policy":
      return safeLoad(
        locale,
        (loc) => import(`@/i18n/messages/legal/refund-policy/${loc}.json`),
        () => import("@/i18n/messages/legal/refund-policy/en.json"),
      );
    case "cookie-policy":
      return safeLoad(
        locale,
        (loc) => import(`@/i18n/messages/legal/cookie-policy/${loc}.json`),
        () => import("@/i18n/messages/legal/cookie-policy/en.json"),
      );
  }
}

export async function loadFreeImageMessages(
  locale: string | undefined,
): Promise<{ generator: IntlMessages }> {
  const data = await safeLoad<{ generator: IntlMessages }>(
    locale,
    (loc) =>
      import(`@/i18n/messages/AI-Image/Free-Image-Generator/${loc}.json`),
    () => import("@/i18n/messages/AI-Image/Free-Image-Generator/en.json"),
  );
  return { generator: data.generator };
}
