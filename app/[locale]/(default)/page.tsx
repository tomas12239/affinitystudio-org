import { getTranslations } from "next-intl/server";
import HomepageGeneratorTabs from "@/components/blocks/homepage-generator-tabs";
import AffinityHomeSections from "@/components/sites/affinity-studio/home-sections";
import { BASE_URL, SITE_NAME, buildCanonical, buildPageMetadata } from "@/lib/seo";
import { loadFreeImageMessages } from "@/lib/i18n-loaders";
import { normalizeLocale } from "@/i18n/locale";
import {
  PAYMENT_PRODUCTS,
  PRICING_ESTIMATE_CREDITS_PER_IMAGE,
  getPricingOutputEstimates,
} from "@/lib/payment/catalog";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const metaT = await getTranslations({ locale: safeLocale, namespace: "metadata" });

  return buildPageMetadata({
    locale: safeLocale,
    pathname: "",
    title: metaT("title"),
    description: metaT("description"),
    ogImage: "/og-home.jpg",
    index: true,
  });
}

export default async function LandingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const metaT = await getTranslations({ locale: safeLocale, namespace: "metadata" });
  const workflowT = await getTranslations({
    locale: safeLocale,
    namespace: "affinityHome.workflowSection",
  });
  const faqT = await getTranslations({
    locale: safeLocale,
    namespace: "affinityHome.faqSection",
  });
  const tabsT = await getTranslations({
    locale: safeLocale,
    namespace: "affinityHome.studioTabs",
  });

  const steps = workflowT.raw("steps") as {
    number: string;
    title: string;
    description: string;
  }[];
  const faqItems = faqT.raw("items") as {
    question: string;
    answer: string;
  }[];

  const freeImageMessages = await loadFreeImageMessages(safeLocale);

  const resolvedBaseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || BASE_URL
  ).replace(/\/+$/, "");
  const pageUrl = buildCanonical(safeLocale, "");
  const pricingUrl = buildCanonical(safeLocale, "/pricing");

  const webAppSchema = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "Affinity Studio AI Photo Editor",
    alternateName: SITE_NAME,
    url: pageUrl,
    applicationCategory: "DesignApplication",
    operatingSystem: "Web Browser (Chrome, Safari, Firefox, Edge, Chromebook)",
    description: metaT("description"),
    offers: [
      {
        "@type": "Offer",
        name: "Starter Access (Free Browser Darkroom)",
        price: "0",
        priceCurrency: "USD",
        url: pageUrl,
        availability: "https://schema.org/InStock",
        description:
          "Free client-side Pixel Lab grading and PNG exports in the browser, plus starter credits on sign-in.",
      },
      ...PAYMENT_PRODUCTS.map((product) => {
        const outputs = getPricingOutputEstimates(product.credits);
        const intervalText =
          product.interval === "month"
            ? "per month"
            : product.interval === "year"
              ? "per year, billed upfront"
              : "one-time pack that never expires";
        return {
          "@type": "Offer",
          name: product.product_name,
          price: (product.amount / 100).toFixed(2),
          priceCurrency: product.currency.toUpperCase(),
          url: `${pricingUrl}#${product.product_id}`,
          availability: "https://schema.org/InStock",
          description: `${product.credits.toLocaleString("en-US")} AI editing credits (${intervalText}; up to ${outputs.images.toLocaleString("en-US")} images at ${PRICING_ESTIMATE_CREDITS_PER_IMAGE} credits per image).`,
        };
      }),
    ],
  };

  const howToSchema = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: workflowT("title"),
    description: workflowT("subtitle"),
    totalTime: "PT2M",
    tool: [{ "@type": "HowToTool", name: SITE_NAME }],
    step: steps.map((step) => ({
      "@type": "HowToStep",
      name: step.title,
      text: step.description,
      image: `${resolvedBaseUrl}/og-home.jpg`,
    })),
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqItems.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(webAppSchema).replace(/</g, "\\u003c"),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(howToSchema).replace(/</g, "\\u003c"),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(faqSchema).replace(/</g, "\\u003c"),
        }}
      />
      <HomepageGeneratorTabs
        locale={safeLocale}
        sectionId="studio"
        initialMode="image"
        imageOnly
        freeImageMessages={{ generator: freeImageMessages.generator }}
        labels={{
          image: tabsT("image"),
          canvas: tabsT("canvas"),
          background: tabsT("background"),
          watermark: tabsT("watermark"),
          upscale: tabsT("upscale"),
          freeImage: tabsT("freeImage"),
        }}
      />
      <AffinityHomeSections />
    </>
  );
}
