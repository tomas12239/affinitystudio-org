import { ChevronDown } from "lucide-react";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";
import { homeReadableHeader, homeSectionContainer } from "./layout";

export function FaqSection({ content }: { content: AiPhotoEditorContent }) {
  return (
<section className="bg-black py-16 sm:py-20 lg:py-24">
  <div className={homeSectionContainer}>
    <ScrollReveal>
    <header className={homeReadableHeader}>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">{content.faq.eyebrow}</p>
      <h2 className="mx-auto mt-4 max-w-[24ch] text-balance text-[clamp(1.85rem,3.4vw,3.25rem)] font-bold leading-[1.08] text-white">{content.faq.title}</h2>
      <p className="mx-auto mt-5 max-w-[58ch] leading-8 text-slate-400">{content.faq.description}</p>
    </header>
    </ScrollReveal>
    <ScrollReveal delay={90}>
    <div className="mt-10 min-w-0 divide-y divide-black/15 border-y border-white/10">
      {content.faq.questions.map((item, index) => (
        <details key={item.question} className="group min-w-0 py-1" open={index === 0}>
          <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-5 py-4 text-left text-base font-bold text-white marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0c8b68] [&::-webkit-details-marker]:hidden sm:text-lg">
            <span className="min-w-0 whitespace-normal">{item.question}</span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0b211a] text-emerald-300" aria-label={content.faq.expand_label}>
              <ChevronDown aria-hidden="true" className="h-4 w-4 transition-transform duration-300 group-open:rotate-180" />
            </span>
          </summary>
          <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 group-open:grid-rows-[1fr]">
            <div className="min-h-0 overflow-hidden">
              <p className="max-w-[66ch] pb-6 pr-12 leading-7 text-slate-400">{item.answer}</p>
            </div>
          </div>
        </details>
      ))}
    </div>
    </ScrollReveal>
  </div>
</section>
  );
}
