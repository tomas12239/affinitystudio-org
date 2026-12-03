import { CircleX, Sparkles } from "lucide-react";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";
import { homeReadableHeader, homeSectionContainer } from "./layout";

export function WhySection({ content }: { content: AiPhotoEditorContent }) {
  return (
<section className="bg-black py-16 sm:py-20 lg:py-24">
  <div className={homeSectionContainer}>
    <div className="min-w-0">
      <ScrollReveal>
      <header className={homeReadableHeader}>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">{content.sections.why.eyebrow}</p>
        <h2 className="mx-auto mt-4 max-w-[24ch] text-balance text-[clamp(1.85rem,3.4vw,3.25rem)] font-bold leading-[1.08] text-white">{content.sections.why.title}</h2>
        <p className="mx-auto mt-5 max-w-[58ch] text-base leading-8 text-slate-400 sm:text-lg">{content.sections.why.description}</p>
      </header>
      </ScrollReveal>
      <ScrollReveal delay={90}>
      <div className="mx-auto mt-10 grid max-w-[1500px] min-w-0 gap-3 sm:grid-cols-2">
        <div className="min-w-0 border border-white/10 bg-[#07100d] p-6 sm:p-7">
          <p className="flex items-center gap-2 text-sm font-bold text-slate-400">
            <CircleX aria-hidden="true" className="h-5 w-5 shrink-0" />
            <span>{content.sections.why.manual_label}</span>
          </p>
          <ul className="mt-6 space-y-4">
            {content.sections.why.manual_items.map((item) => (
              <li key={item} className="border-t border-white/10 pt-4 text-sm leading-6 text-slate-400">{item}</li>
            ))}
          </ul>
        </div>
        <div className="min-w-0 border border-emerald-300/20 bg-[linear-gradient(145deg,#0b211a_0%,#06100d_100%)] p-6 text-white shadow-[0_18px_55px_rgba(12,139,104,0.10)] sm:p-7">
          <p className="flex items-center gap-2 text-sm font-bold text-emerald-300">
            <Sparkles aria-hidden="true" className="h-5 w-5 shrink-0" />
            <span>{content.sections.why.ai_label}</span>
          </p>
          <ul className="mt-6 space-y-4">
            {content.sections.why.ai_items.map((item) => (
              <li key={item} className="border-t border-white/10 pt-4 text-sm leading-6 text-slate-300">{item}</li>
            ))}
          </ul>
        </div>
      </div>
      </ScrollReveal>
    </div>
  </div>
</section>
  );
}
