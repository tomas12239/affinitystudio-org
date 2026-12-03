import Link from "next/link";
import { ArrowRight, Check, ChevronRight, Info, ShieldAlert } from "lucide-react";
import { BASE_URL, SITE_NAME } from "@/lib/seo";

export type ToolPageCopy = {
  slug: string;
  meta: { title: string; description: string };
  hero: { badge: string; h1: string; subtitle: string };
  steps: {
    title: string;
    items: { number: string; title: string; description: string }[];
  };
  benefits: {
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
  callout: { title: string; body: string };
  limits: { title: string; points: string[] };
  faq: { question: string; answer: string }[];
};

const ALL_TOOLS = [
  { href: "/ai-background-remover/", label: "AI Background Remover" },
  { href: "/ai-object-remover/", label: "AI Object Remover" },
  { href: "/ai-photo-upscaler/", label: "AI Photo Upscaler" },
  { href: "/ai-photo-enhancer/", label: "AI Photo Enhancer" },
];

export default function ToolPageShell({
  copy,
  workbench,
}: {
  copy: ToolPageCopy;
  workbench: React.ReactNode;
}) {
  const baseUrl = BASE_URL.replace(/\/+$/, "");
  const pageUrl = `${baseUrl}/${copy.slug}/`;

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${baseUrl}/` },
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

  const related = ALL_TOOLS.filter((t) => !t.href.includes(copy.slug));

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
            <Link href="/" className="hover:text-white transition">
              <span>Affinity Studio</span>
            </Link>
            <ChevronRight className="size-3.5" aria-hidden="true" />
            <span className="text-[#a7f175] font-medium">{copy.hero.h1}</span>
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

      {/* Block 1: 3-Step Numbered Timeline (01/02/03) */}
      <section className="border-b border-white/[0.08] bg-[#141312] py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
            <span>Step-by-Step Workflow</span>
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

      {/* Block 2: 2x2 Borderless-Rail Structured Benefits (Zero Orphan Cards) */}
      <section className="border-b border-white/[0.08] bg-[#050505] py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#a7f175]">
                <span>Practical Advantages</span>
              </p>
              <h2 className="mt-2 font-serif text-3xl font-bold text-white">
                <span>{copy.benefits.title}</span>
              </h2>
              <p className="mt-3 text-sm leading-6 text-[#b3aea5] sm:text-base">
                <span>{copy.benefits.intro}</span>
              </p>
            </div>
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-8">
              {copy.benefits.items.map((item) => (
                <div
                  key={item.title}
                  className="border-l-2 border-[#a7f175]/50 pl-5"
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
        </div>
      </section>

      {/* Block 3: Real-Title Dual Column Comparison (Obsidian vs Warm Cream) */}
      <section className="border-b border-white/[0.08] bg-[#141312] py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-serif text-3xl font-bold text-white sm:text-4xl">
            <span>{copy.comparison.title}</span>
          </h2>
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="rounded-3xl border border-[#a7f175]/35 bg-[#0b0a09] p-7">
              <h3 className="font-serif text-2xl font-bold text-[#a7f175]">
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
              <h3 className="font-serif text-2xl font-bold text-[#121110]">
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

          {/* Block 4 + 5: Studio Craft Callout + Dashed Honest Boundaries */}
          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2">
            <aside className="rounded-2xl border border-[#a7f175]/30 bg-[#191f14] p-6">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#a7f175]">
                <Info className="size-4" aria-hidden="true" />
                <span>Studio Craft Note</span>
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
                <span>Honest Scope & Limits</span>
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

      {/* Block 6: Tool FAQ + Related Tools */}
      <section className="bg-[#050505] py-16">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-serif text-3xl font-bold text-white">
            <span>Frequently Asked Questions</span>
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
                  <span>Continue inside Affinity Studio</span>
                </h2>
                <p className="mt-1 text-sm text-[#aba69d]">
                  <span>
                    Switch smoothly between our browser AI photo tools without
                    leaving your session.
                  </span>
                </p>
              </div>
              <Link
                href="/#studio"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#a7f175] px-4 py-2.5 text-sm font-bold text-[#0b0e09] hover:bg-[#baf690]"
              >
                <span>Open Full Workbench</span>
                <ArrowRight className="size-4" aria-hidden="true" />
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
                  <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
