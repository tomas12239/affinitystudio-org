"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  Check,
  ChevronDown,
  MoveHorizontal,
  SlidersHorizontal,
  Scissors,
  Sparkles,
  ImageUp,
} from "lucide-react";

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

type BeforeAfterItem = {
  id: string;
  title: string;
  toolTag: string;
  beforeImage: string;
  afterImage: string;
  caption: string;
  href: string;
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

function SplitCompareCard({ item }: { item: BeforeAfterItem }) {
  const [split, setSplit] = useState(50);

  return (
    <article className="flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#161513] transition hover:border-white/20">
      <div className="relative aspect-[16/10] w-full select-none overflow-hidden bg-[#0a0a09]">
        {/* After (full) */}
        <img
          src={item.afterImage}
          alt={`${item.title} after editing`}
          width={1280}
          height={720}
          className="absolute inset-0 h-full w-full object-cover"
          loading="eager"
        />
        {/* Before (clipped) */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
        >
          <img
            src={item.beforeImage}
            alt={`${item.title} before editing`}
            width={1280}
            height={720}
            className="h-full w-full object-cover"
            loading="eager"
          />
        </div>
        {/* Divider line + handle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#a7f175] shadow-[0_0_16px_rgba(167,241,117,0.8)]"
          style={{ left: `${split}%` }}
        >
          <span className="absolute left-1/2 top-1/2 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-[#050505] bg-[#a7f175] text-[#050505] shadow-lg">
            <MoveHorizontal className="size-4" />
          </span>
        </div>

        {/* Labels */}
        <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-semibold text-[#e5e0d8] backdrop-blur-xs">
          Before
        </span>
        <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-[#a7f175] px-2.5 py-0.5 text-[11px] font-bold text-[#0a0d08]">
          After
        </span>

        {/* Accessible range slider overlay */}
        <input
          type="range"
          min={5}
          max={95}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
          aria-label={`Compare before and after for ${item.title}`}
          className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>

      <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
        <div>
          <span className="inline-block rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#a7f175]">
            {item.toolTag}
          </span>
          <h3 className="mt-2.5 font-serif text-xl font-bold text-white">
            <span>{item.title}</span>
          </h3>
          <p className="mt-2 text-sm leading-6 text-[#aba69d]">
            <span>{item.caption}</span>
          </p>
        </div>
        <div className="mt-4 pt-2">
          <Link
            href={item.href}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#a7f175] transition hover:text-[#cef9ad]"
          >
            <span>Open tool</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}

export default function AffinityHomeSections() {
  const t = useTranslations("affinityHome");

  const modes = t.raw("modesSection.modes") as ModeItem[];
  const bentoCards = t.raw("bentoSection.cards") as BentoCard[];
  const specs = t.raw("manifestoSection.specs") as SpecItem[];
  const beforeAfterItems = t.raw("beforeAfterSection.items") as BeforeAfterItem[];
  const steps = t.raw("workflowSection.steps") as StepItem[];
  const comparisonCols = t.raw("workflowSection.comparisonColumns") as string[];
  const comparisonRows = t.raw("workflowSection.comparisonRows") as string[][];
  const faqItems = t.raw("faqSection.items") as FaqItem[];

  const [activeModeId, setActiveModeId] = useState(modes[0]?.id || "prompt");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const activeMode = modes.find((m) => m.id === activeModeId) || modes[0];
  const activeStyle = MODE_ACCENTS[activeMode?.accent || "lime"] || MODE_ACCENTS.lime;

  return (
    <div className="bg-[#050505] text-[#f5f2eb]">
      {/* SECTION 1: Affinity-inspired Interactive Mode Switcher ("No more app switching") */}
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
                      href={activeMode.ctaHref}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#a7f175] px-5 py-3 text-sm font-bold text-[#0c100b] transition hover:bg-[#baf690]"
                    >
                      <span>{activeMode.ctaLabel}</span>
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 2: Alternating Obsidian + Warm Cream Editorial Bento Deck */}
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
                        href={card.href}
                        className={`inline-flex items-center gap-1.5 text-sm font-bold transition ${
                          isCream
                            ? "text-[#121110] hover:underline"
                            : "text-[#a7f175] hover:text-[#cef9ad]"
                        }`}
                      >
                        <span>{card.linkLabel}</span>
                        <ArrowRight className="size-4" aria-hidden="true" />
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
        </div>
      </section>

      {/* SECTION 3: Editorial Manifesto Quote + Honest Specs Strip */}
      <section className="border-b border-white/[0.08] bg-[#141312] py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <figure>
            <div
              aria-hidden="true"
              className="font-serif text-7xl font-bold leading-none text-[#a7f175]"
            >
              “
            </div>
            <blockquote className="mt-2 font-serif text-2xl font-bold leading-snug tracking-[-0.02em] text-white sm:text-4xl sm:leading-[1.18]">
              <span>{t("manifestoSection.quote")}</span>
            </blockquote>
            <figcaption className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-5 text-sm">
              <div>
                <p className="font-bold text-white">
                  <span>{t("manifestoSection.attribution")}</span>
                </p>
                <p className="text-[#a8a39b]">
                  <span>{t("manifestoSection.role")}</span>
                </p>
              </div>
              <span
                translate="no"
                className="notranslate font-serif text-lg font-bold text-white/40"
              >
                affinitystudio.org
              </span>
            </figcaption>
          </figure>

          <dl className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {specs.map((spec) => (
              <div
                key={spec.label}
                className="rounded-2xl border border-white/10 bg-[#0b0a09] p-5"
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

      {/* SECTION 4: Interactive Before/After Transformations */}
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
              <table className="w-full border-collapse text-left text-sm">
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

            {/* Mobile stacked comparison cards (zero horizontal overflow on 390px!) */}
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

      {/* SECTION 6: Bespoke AffinityStudio Pricing Overview -> Full Checkout on /pricing/ */}
      <section
        id="pricing"
        className="border-b border-white/[0.08] bg-[#050505] py-16 sm:py-24"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
              <span>Transparent Studio Plans</span>
            </p>
            <h2 className="mt-3 font-serif text-3xl font-bold tracking-[-0.025em] text-white sm:text-5xl">
              <span>Start free in Affinity Studio, scale credits when needed</span>
            </h2>
            <p className="mt-4 text-base leading-7 text-[#b3aea5]">
              <span>
                Run browser Pixel Lab locally with zero credit spend, or pick a
                monthly subscription or non-expiring credit pack for cloud AI
                retouching and 4K upscaling.
              </span>
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
            <article className="flex flex-col justify-between rounded-3xl border border-white/10 bg-[#141312] p-7">
              <div>
                <span className="inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#e5e0d8]">
                  Free Browser Darkroom
                </span>
                <h3 className="mt-4 font-serif text-2xl font-bold text-white">
                  <span>Starter Access</span>
                </h3>
                <p className="mt-2 font-serif text-4xl font-bold text-white">
                  <span>$0</span>
                  <span className="ml-1.5 font-sans text-sm font-normal text-[#9e9990]">
                    / local tools
                  </span>
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-[#c8c3ba]">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#a7f175]" aria-hidden="true" />
                    <span>Unlimited client-side Pixel Lab grading &amp; PNG exports</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#a7f175]" aria-hidden="true" />
                    <span>Starter account credits on Google sign-in</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#a7f175]" aria-hidden="true" />
                    <span>Zero desktop installation required</span>
                  </li>
                </ul>
              </div>
              <Link
                href="/#studio"
                className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-3 text-sm font-bold text-white transition hover:bg-white/[0.12]"
              >
                <span>Open Free Pixel Lab</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </article>

            <article className="flex flex-col justify-between rounded-3xl border border-[#a7f175]/45 bg-[#191f14] p-7 shadow-2xl">
              <div>
                <span className="inline-block rounded-full bg-[#a7f175] px-3 py-1 text-xs font-bold text-[#0b0e09]">
                  Most Popular · Save 50% Yearly
                </span>
                <h3 className="mt-4 font-serif text-2xl font-bold text-white">
                  <span>Pro Darkroom</span>
                </h3>
                <p className="mt-2 font-serif text-4xl font-bold text-[#a7f175]">
                  <span>$9.95</span>
                  <span className="ml-1.5 font-sans text-sm font-normal text-[#c9d6be]">
                    / mo billed annually
                  </span>
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-[#e3ebdc]">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#a7f175]" aria-hidden="true" />
                    <span>12,000 annual AI photo editor &amp; retouch credits</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#a7f175]" aria-hidden="true" />
                    <span>Priority alpha cutouts, object erasure &amp; 4K upscale</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#a7f175]" aria-hidden="true" />
                    <span>Watermark-free commercial exports · cancel anytime</span>
                  </li>
                </ul>
              </div>
              <Link
                href="/pricing/"
                className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-[#a7f175] px-4 py-3 text-sm font-bold text-[#0b0e09] transition hover:bg-[#baf690]"
              >
                <span>Compare All Studio Plans</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </article>

            <article className="flex flex-col justify-between rounded-3xl border border-[#dfd8cb] bg-[#ece7de] p-7 text-[#121110]">
              <div>
                <span className="inline-block rounded-full bg-[#121110]/10 px-3 py-1 text-xs font-bold text-[#121110]">
                  Pay-As-You-Go Top-Ups
                </span>
                <h3 className="mt-4 font-serif text-2xl font-bold text-[#121110]">
                  <span>One-Time Credit Packs</span>
                </h3>
                <p className="mt-2 font-serif text-4xl font-bold text-[#121110]">
                  <span>$4.99</span>
                  <span className="ml-1.5 font-sans text-sm font-normal text-[#4c4842]">
                    starter pack · no renewal
                  </span>
                </p>
                <ul className="mt-5 space-y-2.5 text-sm text-[#383530]">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#121110]" aria-hidden="true" />
                    <span>Non-expiring credits from 150 to 5,000 per pack</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#121110]" aria-hidden="true" />
                    <span>Works across every Affinity Studio AI tool</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#121110]" aria-hidden="true" />
                    <span>Single secure checkout with zero recurring billing</span>
                  </li>
                </ul>
              </div>
              <Link
                href="/pricing/"
                className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-[#121110] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#2a2724]"
              >
                <span>View Credit Packs</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </article>
          </div>
        </div>
      </section>

      {/* SECTION 7: FAQ Accordion */}
      <section id="faq" className="bg-[#141312] py-16 sm:py-24">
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

          <div className="mt-10 divide-y divide-white/10 rounded-3xl border border-white/10 bg-[#0b0a09] px-5 sm:px-8">
            {faqItems.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.question} className="py-5">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 text-left"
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
                  {isOpen && (
                    <p className="mt-3 pr-8 text-sm leading-6 text-[#b3aea5] sm:text-base sm:leading-7">
                      <span>{item.answer}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
