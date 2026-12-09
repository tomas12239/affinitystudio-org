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
import SplitCompareCard, {
  type BeforeAfterItem,
} from "@/components/sites/affinity-studio/split-compare-card";

export type ToolAudiencePersona = {
  badge: string;
  title: string;
  description: string;
  outcome: string;
};

export type ToolReviewItem = {
  quote: string;
  author: string;
  role: string;
  workflow: string;
};

export type ToolPageCopy = {
  slug: string;
  meta: { title: string; description: string };
  hero: { badge: string; h1: string; subtitle: string };
  beforeAfter: {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: BeforeAfterItem[];
  };
  whoUses: {
    eyebrow: string;
    title: string;
    subtitle: string;
    personas: ToolAudiencePersona[];
  };
  steps: {
    title: string;
    items: { number: string; title: string; description: string }[];
  };
  whySection: {
    eyebrow: string;
    title: string;
    intro: string;
    items: { title: string; description: string }[];
  };
  comparison: {
    title: string;
    leftTitle: string;
    leftPoints: string[];
    rightTitle: string;
    rightPoints: string[];
  };
  reviews: {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: ToolReviewItem[];
  };
  callout: { title: string; body: string };
  limits: { title: string; points: string[] };
  faq: { question: string; answer: string }[];
};

const ALL_TOOL_SLUGS = [
  { slug: "ai-background-remover", href: "/ai-background-remover/" },
  { slug: "ai-object-remover", href: "/ai-object-remover/" },
  { slug: "ai-photo-upscaler", href: "/ai-photo-upscaler/" },
  { slug: "ai-photo-enhancer", href: "/ai-photo-enhancer/" },
  { slug: "ai-product-photography", href: "/ai-product-photography/" },
  { slug: "ai-vector-generator", href: "/ai-vector-generator/" },
] as const;

export default async function ToolPageShell({
  locale = "en",
  copy,
  workbench,
}: {
  locale?: string;
  copy: ToolPageCopy;
  workbench: React.ReactNode;
}) {
  const safeLocale = normalizeLocale(locale);
  const t = await getTranslations({ locale: safeLocale, namespace: "toolShell" });
  const baseUrl = BASE_URL.replace(/\/+$/, "");
  const homeUrl = buildCanonical(safeLocale, "");
  const pageUrl = buildCanonical(safeLocale, `/${copy.slug}`);

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: t("home"), item: homeUrl },
      { "@type": "ListItem", position: 2, name: copy.hero.h1, item: pageUrl },
    ],
  };

  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: copy.faq.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };

  const webAppLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: copy.hero.h1,
    url: pageUrl,
    applicationCategory: "DesignApplication",
    operatingSystem: "Web Browser",
    description: copy.meta.description,
    provider: { "@type": "Organization", name: SITE_NAME, url: `${baseUrl}/` },
  };

  const related = ALL_TOOL_SLUGS.filter((item) => item.slug !== copy.slug).map(
    (item) => ({
      href: localizePath(safeLocale, item.href),
      label: t(`toolNames.${item.slug}`),
    }),
  );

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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(webAppLd) }}
      />

      {/* Hero + Live Workbench */}
      <section className="border-b border-white/[0.08] bg-[#050505] pb-14 pt-8 sm:pt-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <nav
            aria-label="Breadcrumb"
            className="mb-5 flex items-center gap-1.5 text-xs text-[#9e9990]"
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
            <span className="font-medium text-[#a7f175]">{copy.hero.h1}</span>
          </nav>

          <div className="mx-auto max-w-4xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-3.5 py-1 text-xs font-semibold text-[#a7f175]">
              <span>{copy.hero.badge}</span>
            </span>
            <h1 className="mt-4 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-5xl sm:leading-[1.08]">
              <span>{copy.hero.h1}</span>
            </h1>
            <p className="mx-auto mt-3.5 max-w-2xl text-sm leading-6 text-[#b3aea5] sm:text-base sm:leading-7">
              <span>{copy.hero.subtitle}</span>
            </p>
          </div>

          <div className="mt-8 rounded-2xl border border-white/10 bg-[#121110] p-2 shadow-2xl sm:p-4">
            {workbench}
          </div>
        </div>
      </section>

      {/* Block 1: Multi-Example Rule-Matched Before & After Sliders (3 per tool page) */}
      <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <span>{copy.beforeAfter.eyebrow}</span>
            </p>
            <h2 className="mt-2.5 font-serif text-3xl font-bold tracking-[-0.02em] text-white sm:text-4xl">
              <span>{copy.beforeAfter.title}</span>
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
              <span>{copy.beforeAfter.subtitle}</span>
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {copy.beforeAfter.items.map((item) => (
              <SplitCompareCard key={item.id} item={item} />
            ))}
          </div>
        </div>
      </section>

      {/* Block 2: Who Uses This Tool (Real User Personas — 4-up balanced grid) */}
      <section className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <Users className="size-3.5" aria-hidden="true" />
              <span>{copy.whoUses.eyebrow}</span>
            </p>
            <h2 className="mt-2.5 font-serif text-3xl font-bold tracking-[-0.02em] text-white sm:text-4xl">
              <span>{copy.whoUses.title}</span>
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
              <span>{copy.whoUses.subtitle}</span>
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {copy.whoUses.personas.map((persona) => (
              <article
                key={persona.title}
                className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#141312] p-6 transition hover:border-[#a7f175]/35"
              >
                <div>
                  <span className="inline-block rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#a7f175]">
                    {persona.badge}
                  </span>
                  <h3 className="mt-4 font-serif text-xl font-bold leading-snug text-white">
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
        </div>
      </section>

      {/* Block 3: 3-Step Numbered Timeline (01/02/03) */}
      <section className="border-b border-white/[0.08] bg-[#141312] py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
            <span>{t("stepWorkflow")}</span>
          </p>
          <h2 className="mt-2 font-serif text-3xl font-bold text-white sm:text-4xl">
            <span>{copy.steps.title}</span>
          </h2>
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

      {/* Block 4: Dedicated Why Choose Section + Dual Column Comparison + Craft & Boundaries */}
      <section className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                <span>{copy.whySection.eyebrow}</span>
              </p>
              <h2 className="mt-2 font-serif text-3xl font-bold text-white">
                <span>{copy.whySection.title}</span>
              </h2>
              <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
                <span>{copy.whySection.intro}</span>
              </p>
            </div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-8">
              {copy.whySection.items.map((item) => (
                <div
                  key={item.title}
                  className="border-s-2 border-[#a7f175]/55 ps-5"
                >
                  <h3 className="font-serif text-lg font-bold text-white">
                    <span>{item.title}</span>
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-[#aba69d]">
                    <span>{item.description}</span>
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Dual Column Comparison (Obsidian vs Warm Cream) */}
          <div className="mt-14">
            <h3 className="font-serif text-2xl font-bold text-white sm:text-3xl">
              <span>{copy.comparison.title}</span>
            </h3>
            <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="rounded-3xl border border-[#a7f175]/35 bg-[#111210] p-7">
                <h4 className="font-serif text-2xl font-bold text-[#a7f175]">
                  <span>{copy.comparison.leftTitle}</span>
                </h4>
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
                <h4 className="font-serif text-2xl font-bold text-[#121110]">
                  <span>{copy.comparison.rightTitle}</span>
                </h4>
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

          {/* Studio Craft Callout + Dashed Honest Boundaries */}
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            <aside className="rounded-2xl border border-[#a7f175]/30 bg-[#191f14] p-6">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#a7f175]">
                <Info className="size-4" aria-hidden="true" />
                <span>{t("studioCraftNote")}</span>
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
                <span>{t("honestScope")}</span>
              </div>
              <h3 className="mt-2.5 font-serif text-xl font-bold text-white">
                <span>{copy.limits.title}</span>
              </h3>
              <ul className="mt-2.5 space-y-2 text-sm leading-6 text-[#b3aea5]">
                {copy.limits.points.map((pt) => (
                  <li key={pt}>• {pt}</li>
                ))}
              </ul>
            </aside>
          </div>
        </div>
      </section>

      {/* Block 5: User Reviews / Creator Feedback (3 grounded cards) */}
      <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <span>{copy.reviews.eyebrow}</span>
            </p>
            <h2 className="mt-2.5 font-serif text-3xl font-bold tracking-[-0.02em] text-white sm:text-4xl">
              <span>{copy.reviews.title}</span>
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
              <span>{copy.reviews.subtitle}</span>
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {copy.reviews.items.map((rev) => (
              <figure
                key={rev.author}
                className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#0b0a09] p-6 sm:p-7"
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
                    {rev.workflow}
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* Block 6: Tool FAQ + Related Tools */}
      <section className="bg-[#050505] py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-serif text-3xl font-bold text-white">
            <span>{t("faqTitle")}</span>
          </h2>
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
            {copy.faq.map((f) => (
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

          <div className="mt-12 rounded-3xl border border-white/10 bg-[#141312] p-6 sm:p-8">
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
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#a7f175] px-4 py-2.5 text-sm font-bold text-[#0b0e09] hover:bg-[#baf690]"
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
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0b0a09] px-4 py-3 text-sm font-semibold text-[#e5e0d8] transition hover:border-[#a7f175]/50 hover:text-[#a7f175]"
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
