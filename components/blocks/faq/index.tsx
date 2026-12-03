import { ArrowRight, ChevronDown, Sparkles } from "lucide-react";
import { getTranslations } from "next-intl/server";

interface FAQItem {
  question: string;
  answer: string;
}

export default async function FAQ() {
  const t = await getTranslations("faq");
  const rawQuestions = t.raw("questions");
  const faqs: FAQItem[] = Array.isArray(rawQuestions) ? rawQuestions : [];

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };

  return (
    <section
      className="bg-black py-14 text-white md:py-24"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />

      <div className="landing-wide-shell">
        <div className="mb-14 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-4 py-1.5 text-xs font-bold text-emerald-300">
            FAQ
          </div>
          <h2 className="mx-auto text-balance text-4xl font-black leading-[1.05] tracking-[-0.03em] text-white md:text-6xl xl:whitespace-nowrap">
            {t("title")}
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-lg leading-8 text-slate-400">
            {t("description")}
          </p>
        </div>

        <div className="w-full">
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0b100e] shadow-sm">
            {faqs.map((faq: FAQItem, index) => (
              <details key={index} className="group border-b border-white/[0.07] last:border-b-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-6 py-4 transition-colors hover:bg-white/[0.04] [&::-webkit-details-marker]:hidden">
                  <h3 className="pr-6 text-left text-base font-bold leading-relaxed text-slate-100 transition-colors group-open:text-emerald-300">
                    {faq.question}
                  </h3>
                  <ChevronDown className="mt-0.5 h-5 w-5 shrink-0 text-slate-500 transition-all duration-300 group-open:rotate-180 group-open:text-emerald-400" />
                </summary>
                <div className="px-6 pb-5">
                  <p className="text-sm leading-relaxed text-slate-400">{faq.answer}</p>
                </div>
              </details>
            ))}
          </div>

          <div className="relative mt-10 overflow-hidden rounded-[28px] border border-slate-800 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-6 text-left shadow-2xl shadow-slate-950/20 sm:p-8 md:mt-14 md:p-10">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_0%,rgba(16,185,129,0.18),transparent_42%)]" />
            <div className="relative z-10 grid gap-8 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-xs font-bold text-emerald-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  Start creating now
                </div>
                <h3 className="max-w-2xl text-3xl font-black leading-[1.02] tracking-[-0.03em] text-white md:text-5xl">
                  {t("cta_title")}
                </h3>
                <p className="mt-4 max-w-xl text-sm leading-6 text-slate-400 md:text-base md:leading-7">
                  {t("cta_description")}
                </p>
              </div>

              <a
                href="#upload-section"
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-emerald-500 px-6 text-sm font-black text-white shadow-lg shadow-emerald-500/25 transition hover:-translate-y-0.5 hover:bg-emerald-400 active:translate-y-0 md:h-14 md:px-8 md:text-base"
              >
                <span>{t("cta_button")}</span>
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
