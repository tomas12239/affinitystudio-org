import { normalizeLocale } from "@/i18n/locale";
import { loadLocaleAssetJson } from "@/lib/i18n-asset-loader";
import type { ToolPageCopy } from "@/components/sites/affinity-studio/tool-page-shell";
import type { StudioInnerToolCopy } from "@/components/sites/affinity-studio/studio-inner-tool-view";
import type { LegalPageCopy } from "@/components/sites/affinity-studio/legal-page-shell";
import type { IntlMessages } from "@/components/blocks/homepage-generator-tabs";

export type ToolSlug =
  | "ai-background-remover"
  | "ai-object-remover"
  | "ai-photo-upscaler"
  | "ai-photo-enhancer";

export type StudioInnerToolSlug =
  | "ai-product-photography"
  | "ai-vector-generator";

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

async function loadFromAssetOrEnglish<T>(
  locale: string | undefined,
  assetDir: string,
  loadEnglish: () => Promise<{ default: T }>,
): Promise<T> {
  const safeLoc = normalizeLocale(locale);
  if (safeLoc !== "en") {
    const localized = await loadLocaleAssetJson<T>(
      `${assetDir}/${safeLoc}.json`,
    );
    if (localized) {
      return localized;
    }
  }
  return (await loadEnglish()).default;
}

export async function loadToolCopy(
  slug: ToolSlug,
  locale: string | undefined,
): Promise<ToolPageCopy> {
  switch (slug) {
    case "ai-background-remover":
      return loadFromAssetOrEnglish(
        locale,
        "tools/ai-background-remover",
        () => import("@/i18n/messages/tools/ai-background-remover/en.json"),
      );
    case "ai-object-remover":
      return loadFromAssetOrEnglish(
        locale,
        "tools/ai-object-remover",
        () => import("@/i18n/messages/tools/ai-object-remover/en.json"),
      );
    case "ai-photo-upscaler":
      return loadFromAssetOrEnglish(
        locale,
        "tools/ai-photo-upscaler",
        () => import("@/i18n/messages/tools/ai-photo-upscaler/en.json"),
      );
    case "ai-photo-enhancer":
      return loadFromAssetOrEnglish(
        locale,
        "tools/ai-photo-enhancer",
        () => import("@/i18n/messages/tools/ai-photo-enhancer/en.json"),
      );
  }
}

export async function loadStudioInnerToolCopy(
  slug: StudioInnerToolSlug,
  locale: string | undefined,
): Promise<StudioInnerToolCopy> {
  switch (slug) {
    case "ai-product-photography":
      return loadFromAssetOrEnglish(
        locale,
        "tools/ai-product-photography",
        () => import("@/i18n/messages/tools/ai-product-photography/en.json"),
      );
    case "ai-vector-generator":
      return loadFromAssetOrEnglish(
        locale,
        "tools/ai-vector-generator",
        () => import("@/i18n/messages/tools/ai-vector-generator/en.json"),
      );
  }
}

export async function loadPricingCopy(
  locale: string | undefined,
): Promise<PricingPageCopy> {
  return loadFromAssetOrEnglish(
    locale,
    "pricing",
    () => import("@/i18n/messages/pricing/en.json"),
  );
}

export async function loadAboutCopy(
  locale: string | undefined,
): Promise<AboutPageCopy> {
  return loadFromAssetOrEnglish(
    locale,
    "about",
    () => import("@/i18n/messages/about/en.json"),
  );
}

export async function loadContactCopy(
  locale: string | undefined,
): Promise<ContactPageCopy> {
  return loadFromAssetOrEnglish(
    locale,
    "contact",
    () => import("@/i18n/messages/contact/en.json"),
  );
}

export async function loadLegalShared(
  locale: string | undefined,
): Promise<LegalSharedCopy> {
  return loadFromAssetOrEnglish(
    locale,
    "legal",
    () => import("@/i18n/messages/legal/en.json"),
  );
}

export async function loadLegalDocCopy(
  doc: LegalDocSlug,
  locale: string | undefined,
): Promise<LegalPageCopy> {
  switch (doc) {
    case "privacy":
      return loadFromAssetOrEnglish(
        locale,
        "legal/privacy",
        () => import("@/i18n/messages/legal/privacy/en.json"),
      );
    case "terms":
      return loadFromAssetOrEnglish(
        locale,
        "legal/terms",
        () => import("@/i18n/messages/legal/terms/en.json"),
      );
    case "refund-policy":
      return loadFromAssetOrEnglish(
        locale,
        "legal/refund-policy",
        () => import("@/i18n/messages/legal/refund-policy/en.json"),
      );
    case "cookie-policy":
      return loadFromAssetOrEnglish(
        locale,
        "legal/cookie-policy",
        () => import("@/i18n/messages/legal/cookie-policy/en.json"),
      );
  }
}

export async function loadFreeImageMessages(
  locale: string | undefined,
): Promise<{ generator: IntlMessages }> {
  const data = await loadFromAssetOrEnglish<{ generator: IntlMessages }>(
    locale,
    "AI-Image/Free-Image-Generator",
    () => import("@/i18n/messages/AI-Image/Free-Image-Generator/en.json"),
  );
  return { generator: data.generator };
}
