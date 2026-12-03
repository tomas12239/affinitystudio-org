import { getTranslations } from "next-intl/server";
import HomepageGeneratorTabs from "@/components/blocks/homepage-generator-tabs";
import AffinityHomeSections from "@/components/sites/affinity-studio/home-sections";
import { BASE_URL, SITE_NAME, buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const metaT = await getTranslations("metadata");

  return buildPageMetadata({
    locale,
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
  const metaT = await getTranslations("metadata");
  const workflowT = await getTranslations("affinityHome.workflowSection");
  const faqT = await getTranslations("affinityHome.faqSection");

  const steps = workflowT.raw("steps") as {
    number: string;
    title: string;
    description: string;
  }[];
  const faqItems = faqT.raw("items") as {
    question: string;
    answer: string;
  }[];

  const freeImageMessages = await import(
    "@/i18n/messages/AI-Image/Free-Image-Generator/en.json"
  ).then((m) => m.default);

  const resolvedBaseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || BASE_URL
  ).replace(/\/+$/, "");

  const webAppSchema = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "Affinity Studio AI Photo Editor",
    alternateName: SITE_NAME,
    url: `${resolvedBaseUrl}/`,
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
        locale={locale}
        sectionId="studio"
        initialMode="image"
        imageOnly
        freeImageMessages={{ generator: freeImageMessages.generator }}
        labels={{
          image: "AI Photo Editor",
          canvas: "Pixel Lab",
          background: "Remove BG",
          watermark: "Erase Object",
          upscale: "4K Upscale",
          freeImage: "Free AI Studio",
        }}
      />
      <AffinityHomeSections />
    </>
  );
}
