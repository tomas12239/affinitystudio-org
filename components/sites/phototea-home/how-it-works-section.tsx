import { ScrollReveal } from "@/components/ui/scroll-reveal";
import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";
import { homeReadableHeader, homeSectionContainer } from "./layout";

export function HowItWorksSection({ content }: { content: AiPhotoEditorContent }) {
  return (
<section className="relative overflow-hidden bg-[#07100d] py-16 sm:py-20 lg:py-24">
  <div aria-hidden="true" className="absolute -right-32 top-1/2 h-96 w-96 -translate-y-1/2 rounded-full border-[70px] border-white/5" />
  <div className={`relative ${homeSectionContainer}`}>
    <ScrollReveal>
    <header className={homeReadableHeader}>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">{content.sections.how_to.eyebrow}</p>
      <h2 className="mx-auto mt-4 max-w-[24ch] text-balance text-[clamp(1.85rem,3.4vw,3.25rem)] font-bold leading-[1.08] text-white">{content.sections.how_to.title}</h2>
      <p className="mx-auto mt-5 max-w-[58ch] text-base leading-8 text-slate-400 sm:text-lg">{content.sections.how_to.description}</p>
    </header>
    </ScrollReveal>
    <ScrollReveal delay={90}>
    <ol className="mt-10 grid gap-0 border-y border-white/10 lg:grid-cols-3">
      {content.sections.how_to.items.map((item, index) => (
        <li key={item.title} className="relative min-w-0 border-b border-white/10 py-8 last:border-b-0 lg:border-b-0 lg:border-r lg:px-5 lg:first:pl-0 lg:last:border-r-0 lg:last:pr-0 xl:px-8">
          <span className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-300">
            {content.sections.how_to.step_label} {index + 1}
          </span>
          <h3 className="mt-5 text-2xl font-bold text-white">{item.title}</h3>
          <p className="mt-3 max-w-[38ch] leading-7 text-slate-400">{item.description}</p>
        </li>
      ))}
    </ol>
    </ScrollReveal>
  </div>
</section>
  );
}
