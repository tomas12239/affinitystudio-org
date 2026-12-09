import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  ArrowRight,
  Check,
  ChevronRight,
  Info,
  ShieldAlert,
  Star,
  Users,
} from "lucide-react";
import { BASE_URL, SITE_NAME, buildCanonical } from "@/lib/seo";
import { localizePath, normalizeLocale } from "@/i18n/locale";
import PricingI18n from "@/components/blocks/pricing-i18n";
import PromptCaseGallery, {
  type PromptCaseItem,
} from "@/components/sites/affinity-studio/prompt-case-gallery";

export type StudioInnerToolCopy = {
  slug: string;
  ogImage: string;
  metaTitle: string;
  metaDescription: string;
  heroBadge: string;
  heroTitle: string;
  heroLead: string;
  defaultPrompt: string;
  heroVisual: {
    src: string;
    alt: string;
    caption: string;
  };
  ui: {
    usePromptLabel: string;
    promptLoadedLabel: string;
    promptRecipesLabel: string;
    comparisonLeftBadge: string;
    comparisonRightBadge: string;
    studioCraftNote: string;
    honestScope: string;
  };
  showcase: {
    eyebrow: string;
    heading: string;
    subtitle: string;
    items: PromptCaseItem[];
  };
  overview: {
    eyebrow: string;
    heading: string;
    paragraphs: string[];
    highlights: string[];
  };
  steps: {
    eyebrow: string;
    heading: string;
    subtitle: string;
    items: { number: string; title: string; description: string }[];
  };
  capabilities: {
    eyebrow: string;
    heading: string;
    subtitle: string;
    items: { title: string; description: string }[];
  };
  whoUses: {
    eyebrow: string;
    heading: string;
    subtitle: string;
    personas: {
      badge: string;
      title: string;
      description: string;
      outcome: string;
    }[];
  };
  comparison: {
    eyebrow: string;
    heading: string;
    leftTitle: string;
    leftPoints: string[];
    rightTitle: string;
    rightPoints: string[];
  };
  reviews: {
    eyebrow: string;
    heading: string;
    subtitle: string;
    items: {
      quote: string;
      author: string;
      role: string;
      workflow: string;
    }[];
  };
  callout: { title: string; body: string };
  limits: { title: string; points: string[] };
  faqSection: {
    eyebrow: string;
    heading: string;
    items: { question: string; answer: string }[];
  };
  relatedSlugs: string[];
};

const TOOL_HREF_MAP: Record<string, string> = {
  "ai-background-remover": "/ai-background-remover/",
  "ai-object-remover": "/ai-object-remover/",
  "ai-photo-upscaler": "/ai-photo-upscaler/",
  "ai-photo-enhancer": "/ai-photo-enhancer/",
  "ai-product-photography": "/ai-product-photography/",
  "ai-vector-generator": "/ai-vector-generator/",
};

export default async function StudioInnerToolView({
  locale = "en",
  copy,
  variant,
  workbench,
}: {
  locale?: string;
  copy: StudioInnerToolCopy;
  variant: "editorial-studio" | "atelier-blueprint";
  workbench: React.ReactNode;
}) {
  const safeLocale = normalizeLocale(locale);
  const t = await getTranslations({ locale: safeLocale, namespace: "toolShell" });
  const baseUrl = BASE_URL.replace(/\/+$/, "");
  const homeUrl = buildCanonical(safeLocale, "");
  const pageUrl = buildCanonical(safeLocale, `/${copy.slug}`);
  const ogAbsUrl = `${baseUrl}${copy.ogImage}`;

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: t("home"), item: homeUrl },
      { "@type": "ListItem", position: 2, name: copy.heroTitle, item: pageUrl },
    ],
  };

  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: copy.faqSection.items.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };

  const howToLd = {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: copy.steps.heading,
    description: copy.steps.subtitle,
    totalTime: "PT2M",
    tool: [{ "@type": "HowToTool", name: SITE_NAME }],
    step: copy.steps.items.map((step) => ({
      "@type": "HowToStep",
      name: step.title,
      text: step.description,
      image: ogAbsUrl,
    })),
  };

  const webAppLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: copy.heroTitle,
    url: pageUrl,
    image: ogAbsUrl,
    applicationCategory: "DesignApplication",
    operatingSystem: "Web Browser",
    description: copy.metaDescription,
    provider: { "@type": "Organization", name: SITE_NAME, url: `${baseUrl}/` },
  };

  const related = copy.relatedSlugs
    .filter((slug) => slug !== copy.slug && TOOL_HREF_MAP[slug])
    .map((slug) => ({
      href: localizePath(safeLocale, TOOL_HREF_MAP[slug]),
      label: t(`toolNames.${slug}`),
    }));

  const isAtelier = variant === "atelier-blueprint";

  return (
    <div className="bg-[#050505] text-[#f5f2eb]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(howToLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webAppLd) }}
      />

      {/* ABOVE THE FOLD: Breadcrumb + 1-Line H1 + 2-Line Lead + 1:1 Full-Width Homepage Generator */}
      <section className="relative overflow-hidden border-b border-white/[0.08] bg-[#050505] pb-12 pt-6 sm:pb-16 sm:pt-9">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[360px] bg-[radial-gradient(ellipse_at_top,rgba(167,241,117,0.11),transparent_64%)]"
        />
        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <nav
            aria-label="Breadcrumb"
            className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-[#9e9990]"
          >
            <Link
              href={localizePath(safeLocale, "/")}
              className="transition hover:text-white"
            >
              <span>{t("brand")}</span>
            </Link>
            <ChevronRight
              className="size-3.5 rtl:rotate-180"
              aria-hidden="true"
            />
            <span className="font-medium text-[#a7f175]">{copy.heroTitle}</span>
          </nav>

          <div className="mx-auto max-w-4xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-3.5 py-1 text-xs font-semibold text-[#a7f175]">
              <span>{copy.heroBadge}</span>
            </span>
            <h1 className="mt-3 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-5xl sm:leading-[1.06]">
              <span>{copy.heroTitle}</span>
            </h1>
            <p className="mx-auto mt-3 max-w-2xl text-balance text-sm leading-6 text-[#b8b3aa] sm:text-base sm:leading-7">
              <span>{copy.heroLead}</span>
            </p>
          </div>

          <div
            id="studio-workbench"
            className="mt-6 w-full rounded-2xl border border-white/10 bg-[#11100f] p-2 shadow-[0_24px_80px_rgba(0,0,0,0.65)] sm:p-4"
          >
            {workbench}
          </div>
        </div>
      </section>

      {!isAtelier ? (
        <>
          {/* VARIANT A (editorial-studio): Visual Hero Feature + 3-Col Case Grid */}
          <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="mx-auto max-w-3xl text-center">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                  <span>{copy.showcase.eyebrow}</span>
                </p>
                <h2 className="mt-2.5 font-serif text-3xl font-bold tracking-[-0.02em] text-white sm:text-4xl">
                  <span>{copy.showcase.heading}</span>
                </h2>
                <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
                  <span>{copy.showcase.subtitle}</span>
                </p>
              </div>

              <figure className="mt-8 overflow-hidden rounded-3xl border border-white/10 bg-[#0b0a09] shadow-2xl">
                <img
                  src={copy.heroVisual.src}
                  alt={copy.heroVisual.alt}
                  width={1200}
                  height={630}
                  loading="eager"
                  className="h-auto w-full object-cover"
                />
                <figcaption className="border-t border-white/[0.08] px-5 py-3.5 text-xs text-[#b3aea5] sm:px-7 sm:text-sm">
                  <span>{copy.heroVisual.caption}</span>
                </figcaption>
              </figure>

              <p className="mt-8 text-center text-xs font-semibold uppercase tracking-[0.14em] text-[#a7f175]">
                <span>{copy.ui.promptRecipesLabel}</span>
              </p>

              <PromptCaseGallery
                items={copy.showcase.items}
                variant="editorial-studio"
                usePromptLabel={copy.ui.usePromptLabel}
                promptLoadedLabel={copy.ui.promptLoadedLabel}
              />
            </div>
          </section>

          {/* Editorial Split Overview */}
          <section className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                    <span>{copy.overview.eyebrow}</span>
                  </p>
                  <h2 className="mt-2.5 font-serif text-3xl font-bold tracking-[-0.02em] text-white sm:text-4xl">
                    <span>{copy.overview.heading}</span>
                  </h2>
                </div>
                <div className="space-y-4 lg:col-span-7">
                  {copy.overview.paragraphs.map((para) => (
                    <p
                      key={para.slice(0, 32)}
                      className="text-sm leading-7 text-[#c5c0b7] sm:text-base"
                    >
                      <span>{para}</span>
                    </p>
                  ))}
                  <ul className="mt-5 space-y-2.5 border-t border-white/10 pt-5 text-sm text-[#e4dfd6]">
                    {copy.overview.highlights.map((hl) => (
                      <li key={hl} className="flex items-start gap-2.5">
                        <Check
                          className="mt-1 size-4 shrink-0 text-[#a7f175]"
                          aria-hidden="true"
                        />
                        <span>{hl}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </section>

          {/* 3-Step Horizontal Timeline */}
          <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                <span>{copy.steps.eyebrow}</span>
              </p>
              <h2 className="mt-2 font-serif text-3xl font-bold text-white sm:text-4xl">
                <span>{copy.steps.heading}</span>
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#b3aea5] sm:text-base">
                <span>{copy.steps.subtitle}</span>
              </p>
              <ol className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
                {copy.steps.items.map((step) => (
                  <li
                    key={step.number}
                    className="rounded-3xl border border-white/10 bg-[#0b0a09] p-6"
                  >
                    <span className="inline-flex size-10 items-center justify-center rounded-xl bg-[#a7f175] font-mono text-sm font-black text-[#0b0e09]">
                      {step.number}
                    </span>
                    <h3 className="mt-4 font-serif text-xl font-bold text-white">
                      <span>{step.title}</span>
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-[#aba69d]">
                      <span>{step.description}</span>
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* 6-Capability Spec Grid */}
          <section className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="max-w-3xl">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                  <span>{copy.capabilities.eyebrow}</span>
                </p>
                <h2 className="mt-2.5 font-serif text-3xl font-bold text-white sm:text-4xl">
                  <span>{copy.capabilities.heading}</span>
                </h2>
                <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
                  <span>{copy.capabilities.subtitle}</span>
                </p>
              </div>
              <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {copy.capabilities.items.map((cap) => (
                  <div
                    key={cap.title}
                    className="rounded-2xl border border-white/10 bg-[#121110] p-6"
                  >
                    <h3 className="font-serif text-lg font-bold text-white">
                      <span>{cap.title}</span>
                    </h3>
                    <p className="mt-2.5 text-sm leading-6 text-[#aba69d]">
                      <span>{cap.description}</span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Who Uses + Comparison + Craft/Limits */}
          <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="max-w-3xl">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                  <Users className="size-3.5" aria-hidden="true" />
                  <span>{copy.whoUses.eyebrow}</span>
                </p>
                <h2 className="mt-2.5 font-serif text-3xl font-bold text-white sm:text-4xl">
                  <span>{copy.whoUses.heading}</span>
                </h2>
                <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
                  <span>{copy.whoUses.subtitle}</span>
                </p>
              </div>
              <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
                {copy.whoUses.personas.map((persona) => (
                  <article
                    key={persona.title}
                    className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#0b0a09] p-6"
                  >
                    <div>
                      <span className="inline-block rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#a7f175]">
                        <span>{persona.badge}</span>
                      </span>
                      <h3 className="mt-4 font-serif text-xl font-bold text-white">
                        <span>{persona.title}</span>
                      </h3>
                      <p className="mt-2.5 text-sm leading-6 text-[#aba69d]">
                        <span>{persona.description}</span>
                      </p>
                    </div>
                    <p className="mt-5 border-t border-white/10 pt-3.5 text-xs font-semibold text-[#e6f9d8]">
                      <span>{persona.outcome}</span>
                    </p>
                  </article>
                ))}
              </div>

              <div className="mt-16">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                  <span>{copy.comparison.eyebrow}</span>
                </p>
                <h2 className="mt-2 font-serif text-3xl font-bold text-white sm:text-4xl">
                  <span>{copy.comparison.heading}</span>
                </h2>
                <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div className="rounded-3xl border border-[#a7f175]/35 bg-[#0b0c0a] p-7">
                    <span className="inline-block rounded-full bg-[#a7f175]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#a7f175]">
                      <span>{copy.ui.comparisonLeftBadge}</span>
                    </span>
                    <h3 className="mt-3 font-serif text-2xl font-bold text-white">
                      <span>{copy.comparison.leftTitle}</span>
                    </h3>
                    <ul className="mt-5 space-y-3 text-sm leading-6 text-[#e4dfd6]">
                      {copy.comparison.leftPoints.map((pt) => (
                        <li key={pt} className="flex items-start gap-2.5">
                          <Check
                            className="mt-1 size-4 shrink-0 text-[#a7f175]"
                            aria-hidden="true"
                          />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-3xl border border-[#dfd8cb] bg-[#ece7de] p-7 text-[#121110]">
                    <span className="inline-block rounded-full bg-[#121110]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#383530]">
                      <span>{copy.ui.comparisonRightBadge}</span>
                    </span>
                    <h3 className="mt-3 font-serif text-2xl font-bold text-[#121110]">
                      <span>{copy.comparison.rightTitle}</span>
                    </h3>
                    <ul className="mt-5 space-y-3 text-sm leading-6 text-[#383530]">
                      {copy.comparison.rightPoints.map((pt) => (
                        <li key={pt} className="flex items-start gap-2.5">
                          <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#121110]" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
                <aside className="rounded-2xl border border-[#a7f175]/30 bg-[#191f14] p-6">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#a7f175]">
                    <Info className="size-4" aria-hidden="true" />
                    <span>{copy.ui.studioCraftNote}</span>
                  </div>
                  <h3 className="mt-2.5 font-serif text-xl font-bold text-white">
                    <span>{copy.callout.title}</span>
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-[#d2d9cc]">
                    <span>{copy.callout.body}</span>
                  </p>
                </aside>
                <aside className="rounded-2xl border border-dashed border-white/25 bg-[#0b0a09] p-6">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#fbbf24]">
                    <ShieldAlert className="size-4" aria-hidden="true" />
                    <span>{copy.ui.honestScope}</span>
                  </div>
                  <h3 className="mt-2.5 font-serif text-xl font-bold text-white">
                    <span>{copy.limits.title}</span>
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-sm leading-6 text-[#b3aea5]">
                    {copy.limits.points.map((pt) => (
                      <li key={pt}>
                        <span>• {pt}</span>
                      </li>
                    ))}
                  </ul>
                </aside>
              </div>
            </div>
          </section>

          {/* Reviews */}
          <section className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="mx-auto max-w-3xl text-center">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                  <span>{copy.reviews.eyebrow}</span>
                </p>
                <h2 className="mt-2.5 font-serif text-3xl font-bold text-white sm:text-4xl">
                  <span>{copy.reviews.heading}</span>
                </h2>
                <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
                  <span>{copy.reviews.subtitle}</span>
                </p>
              </div>
              <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
                {copy.reviews.items.map((rev) => (
                  <figure
                    key={rev.author}
                    className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#121110] p-6 sm:p-7"
                  >
                    <div>
                      <div
                        className="flex items-center gap-1 text-[#a7f175]"
                        aria-label={t("starsAria")}
                      >
                        {[0, 1, 2, 3, 4].map((starIdx) => (
                          <Star
                            key={starIdx}
                            className="size-4 fill-[#a7f175] text-[#a7f175]"
                            aria-hidden="true"
                          />
                        ))}
                      </div>
                      <blockquote className="mt-4 text-sm leading-6 text-[#e4dfd6] sm:text-[15px] sm:leading-7">
                        <span>“{rev.quote}”</span>
                      </blockquote>
                    </div>
                    <figcaption className="mt-6 border-t border-white/10 pt-4">
                      <p className="font-bold text-white">
                        <span>{rev.author}</span>
                      </p>
                      <p className="text-xs text-[#9e9990]">
                        <span>{rev.role}</span>
                      </p>
                      <span className="mt-2.5 inline-block rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-[#a7f175]">
                        <span>{rev.workflow}</span>
                      </span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </section>

          {/* Real Full-Width Reused Pricing */}
          <div className="border-b border-white/[0.08]">
            <PricingI18n sectionId="tool-pricing" />
          </div>

          {/* 6-Item FAQ Grid + Related Tools */}
          <section className="bg-[#050505] py-16">
            <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                <span>{copy.faqSection.eyebrow}</span>
              </p>
              <h2 className="mt-2 font-serif text-3xl font-bold text-white">
                <span>{copy.faqSection.heading}</span>
              </h2>
              <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                {copy.faqSection.items.map((f) => (
                  <div
                    key={f.question}
                    className="rounded-2xl border border-white/10 bg-[#121110] p-5"
                  >
                    <h3 className="text-base font-bold text-white">
                      <span>{f.question}</span>
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-[#aba69d]">
                      <span>{f.answer}</span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </>
      ) : (
        <>
          {/* VARIANT B (atelier-blueprint): Asymmetric Overview + Hero Visual First */}
          <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
                <figure className="overflow-hidden rounded-3xl border border-white/10 bg-[#0b0a09] shadow-2xl lg:col-span-7">
                  <img
                    src={copy.heroVisual.src}
                    alt={copy.heroVisual.alt}
                    width={1200}
                    height={630}
                    loading="eager"
                    className="h-auto w-full object-cover"
                  />
                  <figcaption className="border-t border-white/[0.08] px-5 py-3 text-xs text-[#b3aea5]">
                    <span>{copy.heroVisual.caption}</span>
                  </figcaption>
                </figure>
                <div className="lg:col-span-5">
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                    <span>{copy.overview.eyebrow}</span>
                  </p>
                  <h2 className="mt-2.5 font-serif text-3xl font-bold tracking-[-0.02em] text-white sm:text-4xl">
                    <span>{copy.overview.heading}</span>
                  </h2>
                  <div className="mt-4 space-y-3.5 text-sm leading-7 text-[#c5c0b7] sm:text-base">
                    {copy.overview.paragraphs.map((para) => (
                      <p key={para.slice(0, 32)}>
                        <span>{para}</span>
                      </p>
                    ))}
                  </div>
                  <ul className="mt-5 space-y-2.5 text-sm text-[#e4dfd6]">
                    {copy.overview.highlights.map((hl) => (
                      <li key={hl} className="flex items-start gap-2.5">
                        <Check
                          className="mt-1 size-4 shrink-0 text-[#a7f175]"
                          aria-hidden="true"
                        />
                        <span>{hl}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </section>

          {/* Alternating 3-Row Showcase */}
          <section className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="max-w-3xl">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                  <span>{copy.showcase.eyebrow}</span>
                </p>
                <h2 className="mt-2.5 font-serif text-3xl font-bold text-white sm:text-4xl">
                  <span>{copy.showcase.heading}</span>
                </h2>
                <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
                  <span>{copy.showcase.subtitle}</span>
                </p>
                <p className="mt-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#a7f175]">
                  <span>{copy.ui.promptRecipesLabel}</span>
                </p>
              </div>
              <PromptCaseGallery
                items={copy.showcase.items}
                variant="atelier-blueprint"
                usePromptLabel={copy.ui.usePromptLabel}
                promptLoadedLabel={copy.ui.promptLoadedLabel}
              />
            </div>
          </section>

          {/* Vertical-Rail 3-Step Timeline */}
          <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-20">
            <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                <span>{copy.steps.eyebrow}</span>
              </p>
              <h2 className="mt-2 font-serif text-3xl font-bold text-white sm:text-4xl">
                <span>{copy.steps.heading}</span>
              </h2>
              <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
                <span>{copy.steps.subtitle}</span>
              </p>
              <ol className="mt-8 space-y-4">
                {copy.steps.items.map((step) => (
                  <li
                    key={step.number}
                    className="flex flex-col gap-4 rounded-2xl border border-white/10 bg-[#0b0a09] p-6 sm:flex-row sm:items-start"
                  >
                    <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl border border-[#a7f175]/40 bg-[#a7f175]/12 font-mono text-base font-black text-[#a7f175]">
                      {step.number}
                    </span>
                    <div>
                      <h3 className="font-serif text-xl font-bold text-white">
                        <span>{step.title}</span>
                      </h3>
                      <p className="mt-2 text-sm leading-6 text-[#aba69d]">
                        <span>{step.description}</span>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          {/* Top-Accented Capabilities + Horizontal Persona Spotlights */}
          <section className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <div className="mx-auto max-w-3xl text-center">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                  <span>{copy.capabilities.eyebrow}</span>
                </p>
                <h2 className="mt-2.5 font-serif text-3xl font-bold text-white sm:text-4xl">
                  <span>{copy.capabilities.heading}</span>
                </h2>
                <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
                  <span>{copy.capabilities.subtitle}</span>
                </p>
              </div>
              <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {copy.capabilities.items.map((cap) => (
                  <div
                    key={cap.title}
                    className="border-t-2 border-[#a7f175]/60 bg-[#121110] p-6"
                  >
                    <h3 className="font-serif text-lg font-bold text-white">
                      <span>{cap.title}</span>
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-[#aba69d]">
                      <span>{cap.description}</span>
                    </p>
                  </div>
                ))}
              </div>

              <div className="mt-16">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                  <Users className="size-3.5" aria-hidden="true" />
                  <span>{copy.whoUses.eyebrow}</span>
                </p>
                <h2 className="mt-2.5 font-serif text-3xl font-bold text-white sm:text-4xl">
                  <span>{copy.whoUses.heading}</span>
                </h2>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-[#b3aea5] sm:text-base">
                  <span>{copy.whoUses.subtitle}</span>
                </p>
                <div className="mt-8 space-y-4">
                  {copy.whoUses.personas.map((persona) => (
                    <article
                      key={persona.title}
                      className="grid grid-cols-1 gap-4 rounded-2xl border border-white/10 bg-[#121110] p-6 lg:grid-cols-12 lg:items-center"
                    >
                      <div className="lg:col-span-4">
                        <span className="inline-block rounded-full border border-[#c084fc]/35 bg-[#c084fc]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#c084fc]">
                          <span>{persona.badge}</span>
                        </span>
                        <h3 className="mt-3 font-serif text-xl font-bold text-white">
                          <span>{persona.title}</span>
                        </h3>
                      </div>
                      <p className="text-sm leading-6 text-[#aba69d] lg:col-span-5">
                        <span>{persona.description}</span>
                      </p>
                      <p className="text-xs font-semibold text-[#e6f9d8] lg:col-span-3 lg:text-end">
                        <span>{persona.outcome}</span>
                      </p>
                    </article>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Real Full-Width Reused Pricing (placed mid-page for DOM differentiation) */}
          <div className="border-b border-white/[0.08]">
            <PricingI18n sectionId="tool-pricing" />
          </div>

          {/* Comparison + Craft/Limits */}
          <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-20">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                <span>{copy.comparison.eyebrow}</span>
              </p>
              <h2 className="mt-2 font-serif text-3xl font-bold text-white sm:text-4xl">
                <span>{copy.comparison.heading}</span>
              </h2>
              <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-3xl border border-[#a7f175]/35 bg-[#0b0c0a] p-7">
                  <span className="inline-block rounded-full bg-[#a7f175]/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#a7f175]">
                    <span>{copy.ui.comparisonLeftBadge}</span>
                  </span>
                  <h3 className="mt-3 font-serif text-2xl font-bold text-white">
                    <span>{copy.comparison.leftTitle}</span>
                  </h3>
                  <ul className="mt-5 space-y-3 text-sm leading-6 text-[#e4dfd6]">
                    {copy.comparison.leftPoints.map((pt) => (
                      <li key={pt} className="flex items-start gap-2.5">
                        <Check
                          className="mt-1 size-4 shrink-0 text-[#a7f175]"
                          aria-hidden="true"
                        />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-3xl border border-[#dfd8cb] bg-[#ece7de] p-7 text-[#121110]">
                  <span className="inline-block rounded-full bg-[#121110]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#383530]">
                    <span>{copy.ui.comparisonRightBadge}</span>
                  </span>
                  <h3 className="mt-3 font-serif text-2xl font-bold text-[#121110]">
                    <span>{copy.comparison.rightTitle}</span>
                  </h3>
                  <ul className="mt-5 space-y-3 text-sm leading-6 text-[#383530]">
                    {copy.comparison.rightPoints.map((pt) => (
                      <li key={pt} className="flex items-start gap-2.5">
                        <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#121110]" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
                <aside className="rounded-2xl border border-[#a7f175]/30 bg-[#191f14] p-6">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#a7f175]">
                    <Info className="size-4" aria-hidden="true" />
                    <span>{copy.ui.studioCraftNote}</span>
                  </div>
                  <h3 className="mt-2.5 font-serif text-xl font-bold text-white">
                    <span>{copy.callout.title}</span>
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-[#d2d9cc]">
                    <span>{copy.callout.body}</span>
                  </p>
                </aside>
                <aside className="rounded-2xl border border-dashed border-white/25 bg-[#0b0a09] p-6">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#fbbf24]">
                    <ShieldAlert className="size-4" aria-hidden="true" />
                    <span>{copy.ui.honestScope}</span>
                  </div>
                  <h3 className="mt-2.5 font-serif text-xl font-bold text-white">
                    <span>{copy.limits.title}</span>
                  </h3>
                  <ul className="mt-2.5 space-y-2 text-sm leading-6 text-[#b3aea5]">
                    {copy.limits.points.map((pt) => (
                      <li key={pt}>
                        <span>• {pt}</span>
                      </li>
                    ))}
                  </ul>
                </aside>
              </div>
            </div>
          </section>

          {/* Horizontal Quote Strip Reviews */}
          <section className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-20">
            <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                <span>{copy.reviews.eyebrow}</span>
              </p>
              <h2 className="mt-2.5 font-serif text-3xl font-bold text-white sm:text-4xl">
                <span>{copy.reviews.heading}</span>
              </h2>
              <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
                <span>{copy.reviews.subtitle}</span>
              </p>
              <div className="mt-8 space-y-4">
                {copy.reviews.items.map((rev) => (
                  <figure
                    key={rev.author}
                    className="rounded-2xl border border-white/10 bg-[#121110] p-6"
                  >
                    <div
                      className="flex items-center gap-1 text-[#a7f175]"
                      aria-label={t("starsAria")}
                    >
                      {[0, 1, 2, 3, 4].map((starIdx) => (
                        <Star
                          key={starIdx}
                          className="size-3.5 fill-[#a7f175] text-[#a7f175]"
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <blockquote className="mt-3 text-sm leading-7 text-[#e4dfd6] sm:text-base">
                      <span>“{rev.quote}”</span>
                    </blockquote>
                    <figcaption className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs">
                      <span className="font-bold text-white">
                        {rev.author} · <span className="font-normal text-[#9e9990]">{rev.role}</span>
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-medium text-[#a7f175]">
                        <span>{rev.workflow}</span>
                      </span>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          </section>

          {/* Stacked Divider FAQ */}
          <section className="bg-[#141312] py-16">
            <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                <span>{copy.faqSection.eyebrow}</span>
              </p>
              <h2 className="mt-2 font-serif text-3xl font-bold text-white">
                <span>{copy.faqSection.heading}</span>
              </h2>
              <div className="mt-6 divide-y divide-white/10 border-y border-white/10">
                {copy.faqSection.items.map((f, idx) => (
                  <div key={f.question} className="py-5">
                    <h3 className="flex items-baseline gap-3 text-base font-bold text-white">
                      <span className="font-mono text-xs text-[#a7f175]">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span>{f.question}</span>
                    </h3>
                    <p className="mt-2 ps-7 text-sm leading-6 text-[#aba69d]">
                      <span>{f.answer}</span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </>
      )}

      {/* Bidirectional Related Tools Hub */}
      <section className="border-t border-white/[0.08] bg-[#050505] py-14">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-white/10 bg-[#141312] p-6 sm:p-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="font-serif text-2xl font-bold text-white">
                  <span>{t("continueTitle")}</span>
                </h2>
                <p className="mt-1 text-sm text-[#aba69d]">
                  <span>{t("continueSubtitle")}</span>
                </p>
              </div>
              <Link
                href={localizePath(safeLocale, "/#studio")}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#a7f175] px-4 py-2.5 text-sm font-bold text-[#0b0e09] hover:bg-[#baf690]"
              >
                <span>{t("openFullWorkbench")}</span>
                <ArrowRight
                  className="size-4 rtl:rotate-180"
                  aria-hidden="true"
                />
              </Link>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {related.map((tool) => (
                <Link
                  key={tool.href}
                  href={tool.href}
                  className="flex min-h-[44px] items-center justify-between rounded-xl border border-white/10 bg-[#0b0a09] px-4 py-3 text-sm font-semibold text-[#e5e0d8] transition hover:border-[#a7f175]/50 hover:text-[#a7f175]"
                >
                  <span>{tool.label}</span>
                  <ArrowRight
                    className="size-4 shrink-0 rtl:rotate-180"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
