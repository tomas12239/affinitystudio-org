import Link from "next/link";
import { ChevronRight } from "lucide-react";
import PricingI18n from "@/components/blocks/pricing-i18n";
import { SITE_NAME, buildCanonical, buildPageMetadata } from "@/lib/seo";
import { loadPricingCopy } from "@/lib/i18n-loaders";
import { localizePath, normalizeLocale } from "@/i18n/locale";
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
  const copy = await loadPricingCopy(safeLocale);
  return buildPageMetadata({
    locale: safeLocale,
    pathname: "/pricing",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/pricing-plans.jpg",
    index: true,
  });
}

export default async function PricingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadPricingCopy(safeLocale);
  const homeUrl = buildCanonical(safeLocale, "");
  const pageUrl = buildCanonical(safeLocale, "/pricing");
  const ui = copy.ui || {};

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: ui.breadcrumbHome || "Home",
        item: homeUrl,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: ui.breadcrumbCurrent || "Pricing",
        item: pageUrl,
      },
    ],
  };

  const softwareAppLd = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: `${SITE_NAME} AI Photo Editor`,
    alternateName: SITE_NAME,
    url: pageUrl,
    applicationCategory: "DesignApplication",
    operatingSystem: "Web Browser (Chrome, Safari, Firefox, Edge, Chromebook)",
    description: copy.meta.description,
    offers: [
      {
        "@type": "Offer",
        name: "Starter Access (Free Browser Darkroom)",
        price: "0",
        priceCurrency: "USD",
        url: homeUrl,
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
          url: `${pageUrl}#${product.product_id}`,
          availability: "https://schema.org/InStock",
          description: `${product.credits.toLocaleString("en-US")} AI editing credits (${intervalText}; up to ${outputs.images.toLocaleString("en-US")} images at ${PRICING_ESTIMATE_CREDITS_PER_IMAGE} credits per image).`,
        };
      }),
    ],
  };

  return (
    <div className="bg-[#050505] py-5 text-[#f5f2eb] sm:py-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(breadcrumbLd).replace(/</g, "\\u003c"),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(softwareAppLd).replace(/</g, "\\u003c"),
        }}
      />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <nav
          aria-label="Breadcrumb"
          className="mb-3 flex items-center gap-1.5 text-xs text-[#9e9990]"
        >
          <Link
            href={localizePath(safeLocale, "/")}
            className="transition hover:text-white"
          >
            <span>Affinity Studio</span>
          </Link>
          <ChevronRight
            className="size-3.5 rtl:rotate-180"
            aria-hidden="true"
          />
          <span className="font-medium text-[#a7f175]">
            {ui.breadcrumbCurrent || "Pricing"}
          </span>
        </nav>

        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-3 py-0.5 text-xs font-semibold text-[#a7f175]">
            <span>{copy.hero.badge}</span>
          </span>
          <h1 className="mt-2.5 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-4xl">
            <span>{copy.hero.h1}</span>
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#b3aea5] sm:text-base">
            <span>{copy.hero.subtitle}</span>
          </p>
        </div>

        <div className="mt-5">
          <PricingI18n compactHeader />
        </div>

        <section
          aria-label={ui.ledgerAriaLabel || "Studio credit ledger overview"}
          className="mt-14 overflow-hidden rounded-3xl border border-white/10 bg-[#121110]"
        >
          <img
            src="/images/affinity-studio/og/pricing-plans.jpg"
            alt={
              ui.ledgerImageAlt ||
              "Affinity Studio transparent credit ledger and annual pricing overview"
            }
            width={1200}
            height={630}
            loading="lazy"
            className="h-auto w-full object-cover"
          />
        </section>

        <section
          aria-label={ui.guaranteesAriaLabel || "Billing guarantees"}
          className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3"
        >
          {copy.guarantees.map((g) => (
            <div
              key={g.title}
              className="rounded-2xl border border-white/10 bg-[#141312] p-6"
            >
              <h2 className="font-serif text-xl font-bold text-white">
                <span>{g.title}</span>
              </h2>
              <p className="mt-2 text-sm leading-6 text-[#b3aea5]">
                <span>{g.description}</span>
              </p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
