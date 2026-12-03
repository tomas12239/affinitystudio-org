import { Plus } from "lucide-react";
import type { NewInnerPageFaqContent } from "./types";

export default function NewInnerPageFaq({
  content,
}: {
  content: NewInnerPageFaqContent;
}) {
  if (!content.enabled || !content.title || content.items.length === 0) {
    return null;
  }

  return (
    <section className="relative overflow-hidden bg-black px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/30 to-transparent"
        aria-hidden="true"
      />

      <div className="landing-wide-shell grid gap-8 lg:grid-cols-[0.72fr_1.28fr] lg:gap-16">
        <header>
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              <span>{content.eyebrow}</span>
            </p>
          )}
          <h2 className="mt-4 max-w-3xl text-balance text-4xl font-black leading-[0.96] tracking-[-0.04em] sm:text-5xl lg:text-6xl">
            <span>{content.title}</span>
          </h2>
          {content.description && (
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-400 sm:text-lg sm:leading-8">
              <span>{content.description}</span>
            </p>
          )}
        </header>

        <div className="divide-y divide-white/10 border-y border-white/10">
          {content.items.map((item) => (
            <details key={item.question} className="group py-1">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-5 py-5 text-left text-base font-black leading-6 marker:hidden sm:py-6 sm:text-lg [&::-webkit-details-marker]:hidden">
                <span>{item.question}</span>
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-white/10 bg-white/[0.035] text-emerald-300 transition group-open:rotate-45 group-open:border-emerald-300/30 group-open:bg-emerald-300/10">
                  <Plus className="size-4" aria-hidden="true" />
                </span>
              </summary>
              <div className="max-w-3xl pb-6 pr-12 text-sm leading-7 text-slate-400 sm:text-base sm:leading-8">
                <p>
                  <span>{item.answer}</span>
                </p>
              </div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
