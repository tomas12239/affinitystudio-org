import { Plus } from "lucide-react";
import type { DolaAIVideoFaqContent } from "./types";

export default function DolaAIVideoFaq({
  content,
}: {
  content: DolaAIVideoFaqContent;
}) {
  if (!content.title && content.items.length === 0) return null;

  const schema =
    content.items.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: content.items.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.answer,
            },
          })),
        }
      : null;

  return (
    <section className="bg-black px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      {schema && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }}
        />
      )}
      <div className="landing-wide-shell grid gap-10 lg:grid-cols-[0.72fr_1.28fr] lg:gap-16">
        <header>
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              {content.eyebrow}
            </p>
          )}
          {(content.title || content.title_accent) && (
            <h2 className="mt-4 text-balance text-4xl font-black leading-[1.05] tracking-[-0.03em] text-white md:text-6xl">
              {content.title}{" "}
              {content.title_accent && (
                <span className="text-emerald-300">{content.title_accent}</span>
              )}
            </h2>
          )}
          {content.description && (
            <p className="mt-4 text-lg leading-8 text-slate-400">
              {content.description}
            </p>
          )}
        </header>

        <div className="border-t border-white/10">
          {content.items.map((item, index) => (
            <details
              key={`${item.question}-${index}`}
              className="group border-b border-white/10"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-5 py-6 text-left text-base font-bold leading-relaxed marker:hidden [&::-webkit-details-marker]:hidden">
                <span>{item.question}</span>
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.04]">
                  <Plus className="size-4 transition-transform group-open:rotate-45" />
                </span>
              </summary>
              <p className="max-w-2xl pb-6 pr-10 text-sm leading-7 text-slate-400">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
