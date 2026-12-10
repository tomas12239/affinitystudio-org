"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { localizePath } from "@/i18n/locale";
import {
  ArrowRight,
  Check,
  ChevronDown,
  SlidersHorizontal,
  Scissors,
  Sparkles,
  ImageUp,
  Star,
  Users,
} from "lucide-react";
import SplitCompareCard, {
  type BeforeAfterItem,
} from "@/components/sites/affinity-studio/split-compare-card";
import { PAYMENT_PRODUCTS } from "@/lib/payment/catalog";

type ModeItem = {
  id: string;
  label: string;
  accent: string;
  headline: string;
  description: string;
  bullets: string[];
  image: string;
  imageAlt: string;
  ctaLabel: string;
  ctaHref: string;
};

type PersonaCard = {
  badge: string;
  title: string;
  description: string;
  outcome: string;
  href: string;
  ctaLabel: string;
};

type BentoCard = {
  tone: "dark" | "cream";
  tag: string;
  title: string;
  body: string;
  image: string;
  imageAlt: string;
  href: string;
  linkLabel: string;
};

type StepItem = {
  number: string;
  title: string;
  description: string;
};

type SpecItem = {
  label: string;
  value: string;
  detail: string;
};

type ReviewItem = {
  quote: string;
  author: string;
  role: string;
  workflow: string;
};

type FaqItem = {
  question: string;
  answer: string;
};

const MODE_ACCENTS: Record<
  string,
  { pillActive: string; icon: typeof Sparkles; dot: string }
> = {
  lime: {
    pillActive: "bg-[#a7f175] text-[#0b0e09]",
    icon: Sparkles,
    dot: "bg-[#a7f175]",
  },
  cyan: {
    pillActive: "bg-[#00d4ff] text-[#041418]",
    icon: SlidersHorizontal,
    dot: "bg-[#00d4ff]",
  },
  violet: {
    pillActive: "bg-[#c084fc] text-[#170924]",
    icon: Scissors,
    dot: "bg-[#c084fc]",
  },
  amber: {
    pillActive: "bg-[#fbbf24] text-[#1d1302]",
    icon: ImageUp,
    dot: "bg-[#fbbf24]",
  },
};

export default function AffinityHomeSections() {
  const locale = useLocale();
  const t = useTranslations("affinityHome");

  const modes = t.raw("modesSection.modes") as ModeItem[];
  const beforeAfterItems = t.raw("beforeAfterSection.items") as BeforeAfterItem[];
  const personas = t.raw("whoUsesSection.personas") as PersonaCard[];
  const bentoCards = t.raw("bentoSection.cards") as BentoCard[];
  const specs = t.raw("manifestoSection.specs") as SpecItem[];
  const steps = t.raw("workflowSection.steps") as StepItem[];
  const comparisonCols = t.raw("workflowSection.comparisonColumns") as string[];
  const comparisonRows = t.raw("workflowSection.comparisonRows") as string[][];
  const reviews = t.raw("reviewsSection.items") as ReviewItem[];
  const faqItems = t.raw("faqSection.items") as FaqItem[];
  const starterFeatures = t.raw("pricingPreview.starter.features") as string[];
  const proFeatures = t.raw("pricingPreview.pro.features") as string[];
  const packsFeatures = t.raw("pricingPreview.packs.features") as string[];

  const [activeModeId, setActiveModeId] = useState(modes[0]?.id || "prompt");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const activeMode = modes.find((m) => m.id === activeModeId) || modes[0];
  const activeStyle =
    MODE_ACCENTS[activeMode?.accent || "lime"] || MODE_ACCENTS.lime;

  return (
    <div className="bg-[#050505] text-[#f5f2eb]">
      {/* SECTION 1: Interactive 4-Mode Studio Switcher */}
      <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <span>{t("modesSection.eyebrow")}</span>
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-5xl sm:leading-[1.08]">
              <span>{t("modesSection.title")}</span>
            </h2>
            <p className="mt-4 text-base leading-7 text-[#b3aea5]">
              <span>{t("modesSection.subtitle")}</span>
            </p>
          </div>

          {/* Studio Mode Pill Bar */}
          <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
            <div className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/10 bg-[#0b0a09] p-1.5">
              {modes.map((m) => {
                const style = MODE_ACCENTS[m.accent] || MODE_ACCENTS.lime;
                const Icon = style.icon;
                const isSelected = m.id === activeMode.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setActiveModeId(m.id)}
                    aria-pressed={isSelected}
                    className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
                      isSelected
                        ? style.pillActive
                        : "text-[#c5c0b7] hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Mode Showcase Stage */}
          {activeMode && (
            <div className="mt-8 overflow-hidden rounded-3xl border border-white/10 bg-[#0b0a09] p-5 shadow-2xl sm:p-8">
              <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
                <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#141312] lg:col-span-7">
                  <img
                    src={activeMode.image}
                    alt={activeMode.imageAlt}
                    width={1280}
                    height={720}
                    className="aspect-[16/10] w-full object-cover"
                    loading="eager"
                  />
                </div>
                <div className="lg:col-span-5">
                  <div className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 text-xs font-semibold text-white">
                    <span className={`size-2 rounded-full ${activeStyle.dot}`} />
                    <span>{activeMode.label}</span>
                  </div>
                  <h3 className="mt-4 font-serif text-2xl font-bold leading-tight text-white sm:text-3xl">
                    <span>{activeMode.headline}</span>
                  </h3>
                  <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base sm:leading-7">
                    <span>{activeMode.description}</span>
                  </p>
                  <ul className="mt-5 space-y-2.5 text-sm text-[#ddd8cf]">
                    {activeMode.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 size-4 shrink-0 text-[#a7f175]"
                          aria-hidden="true"
                        />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-7">
                    <Link
                      href={localizePath(locale, activeMode.ctaHref)}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#a7f175] px-5 py-3 text-sm font-bold text-[#0c100b] transition hover:bg-[#baf690]"
                    >
                      <span>{activeMode.ctaLabel}</span>
                      <ArrowRight
                        className="size-4 rtl:rotate-180"
                        aria-hidden="true"
                      />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2: Interactive Rule-Matched Before & After Results (4 pairs covering all 4 tools) */}
      <section className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <span>{t("beforeAfterSection.eyebrow")}</span>
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-5xl sm:leading-[1.08]">
              <span>{t("beforeAfterSection.title")}</span>
            </h2>
            <p className="mt-4 text-base leading-7 text-[#b3aea5]">
              <span>{t("beforeAfterSection.subtitle")}</span>
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
            {beforeAfterItems.map((item) => (
              <SplitCompareCard key={item.id} item={item} />
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 3: Who Uses Affinity Studio (True User Personas) */}
      <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <Users className="size-3.5" aria-hidden="true" />
              <span>{t("whoUsesSection.eyebrow")}</span>
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-5xl sm:leading-[1.08]">
              <span>{t("whoUsesSection.title")}</span>
            </h2>
            <p className="mt-4 text-base leading-7 text-[#b3aea5]">
              <span>{t("whoUsesSection.subtitle")}</span>
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {personas.map((persona) => (
              <article
                key={persona.title}
                className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#0b0a09] p-6 transition hover:border-[#a7f175]/35"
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
                <div className="mt-5 border-t border-white/10 pt-4">
                  <p className="text-xs font-semibold text-[#e6f9d8]">
                    <span>{persona.outcome}</span>
                  </p>
                  <Link
                    href={localizePath(locale, persona.href)}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#a7f175] transition hover:text-[#cef9ad]"
                  >
                    <span>{persona.ctaLabel}</span>
                    <ArrowRight
                      className="size-3.5 rtl:rotate-180"
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 4: Dedicated Why Choose Affinity Studio (Obsidian + Warm Cream Bento + Specs) */}
      <section className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <span>{t("bentoSection.eyebrow")}</span>
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-5xl sm:leading-[1.08]">
              <span>{t("bentoSection.title")}</span>
            </h2>
            <p className="mt-4 text-base leading-7 text-[#b3aea5]">
              <span>{t("bentoSection.subtitle")}</span>
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
            {bentoCards.map((card) => {
              const isCream = card.tone === "cream";
              return (
                <article
                  key={card.title}
                  className={`flex flex-col justify-between overflow-hidden rounded-3xl border p-6 sm:p-8 ${
                    isCream
                      ? "border-[#dfd8cb] bg-[#ece7de] text-[#121110]"
                      : "border-white/10 bg-[#171614] text-white"
                  }`}
                >
                  <div>
                    <span
                      className={`inline-block rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${
                        isCream
                          ? "bg-[#121110]/10 text-[#121110]"
                          : "bg-[#a7f175]/15 text-[#a7f175]"
                      }`}
                    >
                      {card.tag}
                    </span>
                    <h3
                      className={`mt-4 font-serif text-2xl font-bold leading-snug sm:text-[1.75rem] ${
                        isCream ? "text-[#121110]" : "text-white"
                      }`}
                    >
                      <span>{card.title}</span>
                    </h3>
                    <p
                      className={`mt-3 text-sm leading-6 sm:text-base sm:leading-7 ${
                        isCream ? "text-[#3f3c37]" : "text-[#b3aea5]"
                      }`}
                    >
                      <span>{card.body}</span>
                    </p>
                    <div className="mt-5">
                      <Link
                        href={localizePath(locale, card.href)}
                        className={`inline-flex items-center gap-1.5 text-sm font-bold transition ${
                          isCream
                            ? "text-[#121110] hover:underline"
                            : "text-[#a7f175] hover:text-[#cef9ad]"
                        }`}
                      >
                        <span>{card.linkLabel}</span>
                        <ArrowRight
                          className="size-4 rtl:rotate-180"
                          aria-hidden="true"
                        />
                      </Link>
                    </div>
                  </div>

                  <div className="mt-6 overflow-hidden rounded-2xl border border-black/10">
                    <img
                      src={card.image}
                      alt={card.imageAlt}
                      width={1280}
                      height={720}
                      className="aspect-[16/10] w-full object-cover"
                      loading="eager"
                    />
                  </div>
                </article>
              );
            })}
          </div>

          <dl className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {specs.map((spec) => (
              <div
                key={spec.label}
                className="rounded-2xl border border-white/10 bg-[#141312] p-5"
              >
                <dt className="text-xs font-bold uppercase tracking-wider text-[#a7f175]">
                  <span>{spec.label}</span>
                </dt>
                <dd className="mt-2 font-serif text-2xl font-bold text-white">
                  <span>{spec.value}</span>
                </dd>
                <p className="mt-1.5 text-xs leading-5 text-[#a8a39b]">
                  <span>{spec.detail}</span>
                </p>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* SECTION 5: 3-Step Numbered Timeline + Honest Comparison Table */}
      <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <span>{t("workflowSection.eyebrow")}</span>
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-5xl sm:leading-[1.08]">
              <span>{t("workflowSection.title")}</span>
            </h2>
            <p className="mt-4 text-base leading-7 text-[#b3aea5]">
              <span>{t("workflowSection.subtitle")}</span>
            </p>
          </div>

          <ol className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {steps.map((step) => (
              <li
                key={step.number}
                className="relative rounded-3xl border border-white/10 bg-[#0b0a09] p-6 sm:p-7"
              >
                <span className="inline-flex size-11 items-center justify-center rounded-xl bg-[#a7f175] font-mono text-base font-black text-[#0b0e09]">
                  {step.number}
                </span>
                <h3 className="mt-5 font-serif text-xl font-bold text-white">
                  <span>{step.title}</span>
                </h3>
                <p className="mt-2.5 text-sm leading-6 text-[#aba69d]">
                  <span>{step.description}</span>
                </p>
              </li>
            ))}
          </ol>

          {/* Honest Desktop vs Browser Comparison */}
          <div className="mt-16 rounded-3xl border border-white/10 bg-[#0b0a09] p-6 sm:p-8">
            <h3 className="font-serif text-2xl font-bold text-white sm:text-3xl">
              <span>{t("workflowSection.comparisonTitle")}</span>
            </h3>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#aba69d] sm:text-base">
              <span>{t("workflowSection.comparisonSubtitle")}</span>
            </p>

            {/* Desktop table */}
            <div className="mt-6 hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-start text-sm">
                <thead>
                  <tr className="border-b border-white/15">
                    {comparisonCols.map((col, idx) => (
                      <th
                        key={col}
                        className={`px-4 py-3 font-bold ${
                          idx === 1 ? "text-[#a7f175]" : "text-white"
                        }`}
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {comparisonRows.map((row) => (
                    <tr key={row[0]}>
                      <td className="px-4 py-4 font-semibold text-white">
                        {row[0]}
                      </td>
                      <td className="px-4 py-4 font-medium text-[#e6f9d8]">
                        {row[1]}
                      </td>
                      <td className="px-4 py-4 text-[#aba69d]">{row[2]}</td>
                      <td className="px-4 py-4 text-[#aba69d]">{row[3]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile stacked comparison cards */}
            <div className="mt-6 space-y-4 md:hidden">
              {comparisonRows.map((row) => (
                <div
                  key={row[0]}
                  className="rounded-2xl border border-white/10 bg-[#141312] p-4 space-y-2.5 text-sm"
                >
                  <p className="font-bold text-white">{row[0]}</p>
                  <p className="text-[#a7f175]">
                    <strong>{comparisonCols[1]}:</strong> {row[1]}
                  </p>
                  <p className="text-[#aba69d]">
                    <strong className="text-white">{comparisonCols[2]}:</strong>{" "}
                    {row[2]}
                  </p>
                  <p className="text-[#aba69d]">
                    <strong className="text-white">{comparisonCols[3]}:</strong>{" "}
                    {row[3]}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 6: User Reviews / Creator Feedback */}
      <section className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <span>{t("reviewsSection.eyebrow")}</span>
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-5xl">
              <span>{t("reviewsSection.title")}</span>
            </h2>
            <p className="mt-4 text-base leading-7 text-[#b3aea5]">
              <span>{t("reviewsSection.subtitle")}</span>
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {reviews.map((rev) => (
              <figure
                key={rev.author}
                className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#141312] p-6 sm:p-7"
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

      {/* SECTION 7: Bespoke Pricing Overview -> Full Checkout on /pricing/ */}
      <section
        id="pricing"
        className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <span>{t("pricingPreview.eyebrow")}</span>
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-5xl">
              <span>{t("pricingPreview.title")}</span>
            </h2>
            <p className="mt-4 text-base leading-7 text-[#b3aea5]">
              <span>{t("pricingPreview.subtitle")}</span>
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <article className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#0b0a09] p-7">
              <div>
                <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#e5e0d8]">
                  {t("pricingPreview.starter.badge")}
                </span>
                <h3 className="mt-4 font-serif text-2xl font-bold text-white">
                  <span>{t("pricingPreview.starter.title")}</span>
                </h3>
                <p className="mt-2 font-serif text-4xl font-bold text-white">
                  <span translate="no">{t("pricingPreview.starter.price")}</span>
                  <span className="ms-1.5 font-sans text-sm font-normal text-[#9e9990]">
                    {t("pricingPreview.starter.unit")}
                  </span>
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-[#c8c3ba]">
                  {starterFeatures.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 size-4 shrink-0 text-[#a7f175]"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={localizePath(locale, "/#studio")}
                className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-sm font-bold text-white transition hover:bg-white/[0.12]"
              >
                <span>{t("pricingPreview.starter.cta")}</span>
                <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
              </Link>
            </article>

            <article className="flex flex-col justify-between rounded-3xl border border-[#a7f175]/45 bg-[#191f14] p-7 shadow-2xl">
              <div>
                <span className="inline-block rounded-full bg-[#a7f175] px-3 py-1 text-xs font-bold text-[#0b0e09]">
                  {t("pricingPreview.pro.badge")}
                </span>
                <h3 className="mt-4 font-serif text-2xl font-bold text-white">
                  <span>{t("pricingPreview.pro.title")}</span>
                </h3>
                <p className="mt-2 font-serif text-4xl font-bold text-[#a7f175]">
                  <span translate="no">{t("pricingPreview.pro.price")}</span>
                  <span className="ms-1.5 font-sans text-sm font-normal text-[#c9d6be]">
                    {t("pricingPreview.pro.unit")}
                  </span>
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-[#e3ebdc]">
                  {proFeatures.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 size-4 shrink-0 text-[#a7f175]"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={localizePath(locale, "/pricing/")}
                className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-[#a7f175] px-4 py-3 text-sm font-bold text-[#0b0e09] transition hover:bg-[#baf690]"
              >
                <span>{t("pricingPreview.pro.cta")}</span>
                <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
              </Link>
            </article>

            <article className="flex flex-col justify-between rounded-3xl border border-[#dfd8cb] bg-[#ece7de] p-7 text-[#121110]">
              <div>
                <span className="inline-block rounded-full bg-[#121110]/10 px-3 py-1 text-xs font-bold text-[#121110]">
                  {t("pricingPreview.packs.badge")}
                </span>
                <h3 className="mt-4 font-serif text-2xl font-bold text-[#121110]">
                  <span>{t("pricingPreview.packs.title")}</span>
                </h3>
                <p className="mt-2 font-serif text-4xl font-bold text-[#121110]">
                  <span translate="no">{t("pricingPreview.packs.price")}</span>
                  <span className="ms-1.5 font-sans text-sm font-normal text-[#4c4842]">
                    {t("pricingPreview.packs.unit")}
                  </span>
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-[#383530]">
                  {packsFeatures.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 size-4 shrink-0 text-[#121110]"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href={localizePath(locale, "/pricing/")}
                className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-[#121110] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#2a2724]"
              >
                <span>{t("pricingPreview.packs.cta")}</span>
                <ArrowRight className="size-4 rtl:rotate-180" aria-hidden="true" />
              </Link>
            </article>
          </div>

          <details className="mt-6 rounded-2xl border border-white/10 bg-[#0b0a09] px-5 py-3 text-xs text-[#b3aea5]">
            <summary className="cursor-pointer font-semibold text-[#e5e0d8]">
              {t("pricingPreview.pro.cta")} (USD)
            </summary>
            <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <li>
                <span className="font-semibold text-white">Starter Access</span>:{" "}
                <span translate="no">$0 USD</span>
              </li>
              {PAYMENT_PRODUCTS.map((product) => (
                <li key={product.product_id}>
                  <span className="font-semibold text-white">{product.product_name}</span>:{" "}
                  <span translate="no">
                    ${(product.amount / 100).toFixed(2)} USD
                  </span>{" "}
                  · {product.credits.toLocaleString("en-US")} credits (
                  {product.interval === "month"
                    ? "monthly"
                    : product.interval === "year"
                      ? "annual upfront"
                      : "one-time"}
                  )
                </li>
              ))}
            </ul>
          </details>
        </div>
      </section>

      {/* SECTION 8: FAQ Accordion */}
      <section id="faq" className="bg-[#050505] py-16 sm:py-24">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <span>{t("faqSection.eyebrow")}</span>
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-5xl">
              <span>{t("faqSection.title")}</span>
            </h2>
            <p className="mt-3 text-base leading-7 text-[#b3aea5]">
              <span>{t("faqSection.subtitle")}</span>
            </p>
          </div>

          <div className="mt-10 divide-y divide-white/10 rounded-3xl border border-white/10 bg-[#141312] px-5 sm:px-8">
            {faqItems.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.question} className="py-5">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 text-start"
                  >
                    <h3 className="text-base font-bold text-white sm:text-lg">
                      <span>{item.question}</span>
                    </h3>
                    <ChevronDown
                      className={`size-5 shrink-0 text-[#a7f175] transition-transform ${
                        isOpen ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  <p
                    className={
                      isOpen
                        ? "mt-3 pe-8 text-sm leading-6 text-[#b3aea5] sm:text-base sm:leading-7"
                        : "hidden"
                    }
                    aria-hidden={!isOpen}
                  >
                    <span>{item.answer}</span>
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
