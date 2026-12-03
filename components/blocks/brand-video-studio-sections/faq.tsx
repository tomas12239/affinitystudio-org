import { Plus } from "lucide-react";
import type { BrandVideoFaqContent } from "@/components/blocks/brand-video-sections/types";

export default function BrandVideoStudioFaq({
  content,
}: {
  content: BrandVideoFaqContent;
}) {
  if (!content.enabled || !content.title || content.items.length === 0) {
    return null;
  }

  return (
    <section id="faq" className="bg-[#020806] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div className="landing-wide-shell">
        <header className="mx-auto max-w-4xl text-center">
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              <span>{content.eyebrow}</span>
            </p>
          )}
          <h2 className="mt-3 text-balance text-3xl font-black leading-[1] tracking-[-0.04em] sm:text-4xl lg:text-5xl">
            <span>{content.title}</span>
          </h2>
          {content.description && (
            <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
              <span>{content.description}</span>
            </p>
          )}
        </header>

        <div className="mx-auto mt-10 grid max-w-6xl items-start gap-3 lg:grid-cols-2">
          {content.items.map((item, index) => (
            <details
              key={`${item.question}-${index}`}
              className="group rounded-[1.3rem] border border-white/10 bg-[#07110d] open:border-emerald-300/30"
            >
              <summary className="flex min-h-20 cursor-pointer list-none items-center justify-between gap-5 px-5 py-5 text-base font-black leading-6 sm:px-6 sm:text-lg [&::-webkit-details-marker]:hidden">
                <span>{item.question}</span>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/10 text-emerald-300 transition group-open:rotate-45 group-open:border-emerald-300/35">
                  <Plus className="size-4" aria-hidden="true" />
                </span>
              </summary>
              <p className="px-5 pb-5 pr-14 text-sm leading-6 text-slate-400 sm:px-6 sm:pb-6 sm:pr-16 sm:text-base sm:leading-7">
                <span>{item.answer}</span>
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
