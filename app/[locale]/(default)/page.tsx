import { getTranslations } from "next-intl/server";
import HomepageGeneratorTabs from "@/components/blocks/homepage-generator-tabs";
import AffinityHomeSections from "@/components/sites/affinity-studio/home-sections";
import { BASE_URL, SITE_NAME, buildCanonical, buildPageMetadata } from "@/lib/seo";
import { loadFreeImageMessages } from "@/lib/i18n-loaders";
import { normalizeLocale } from "@/i18n/locale";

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

  const webAppSchema = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "Affinity Studio AI Photo Editor",
    alternateName: SITE_NAME,
    url: pageUrl,
    applicationCategory: "DesignApplication",
    operatingSystem: "Web Browser (Chrome, Safari, Firefox, Edge, Chromebook)",
    description: metaT("description"),
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webAppSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(howToSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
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
