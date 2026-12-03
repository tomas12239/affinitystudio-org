import { ImagePlus, Layers3, MessageSquareText, Palette, ShieldCheck, Sparkles, WandSparkles } from "lucide-react";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";
import { homeReadableHeader, homeSectionContainer } from "./layout";

const capabilityIcons = [MessageSquareText, Layers3, ImagePlus, Palette, WandSparkles, ShieldCheck];

export function CapabilitiesSection({ content }: { content: AiPhotoEditorContent }) {
  return (
<section className="relative overflow-hidden border-y border-white/10 bg-[radial-gradient(circle_at_8%_12%,rgba(16,185,129,0.14),transparent_24%),radial-gradient(circle_at_92%_88%,rgba(16,185,129,0.08),transparent_22%),linear-gradient(180deg,#000000_0%,#030806_100%)] py-16 text-white sm:py-20 lg:py-24">
  <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#0c8b68]/35 to-transparent" />
  <div className={homeSectionContainer}>
    <ScrollReveal>
    <header className={homeReadableHeader}>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">
        {content.sections.capabilities.eyebrow}
      </p>
      <h2 className="mx-auto mt-4 max-w-[24ch] text-balance text-[clamp(1.85rem,3.4vw,3.25rem)] font-bold leading-[1.08]">
        {content.sections.capabilities.title}
      </h2>
      <p className="mx-auto mt-5 max-w-[62ch] text-base leading-8 text-slate-400 sm:text-lg">
        {content.sections.capabilities.description}
      </p>
    </header>
    </ScrollReveal>

    <ScrollReveal delay={90}>
    <div className="mt-10 grid min-w-0 gap-x-6 sm:grid-cols-2 lg:grid-cols-3 xl:gap-x-10">
      {content.sections.capabilities.items.map((item, index) => {
        const Icon = capabilityIcons[index] || Sparkles;
        return (
          <article
            key={item.title}
            className="group min-w-0 border-t border-white/10 py-8"
          >
            <div className="flex items-start justify-between gap-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-emerald-300/20 bg-[#07100d] text-emerald-300 shadow-[0_10px_28px_rgba(12,139,104,0.10)]">
                <Icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="text-sm font-bold tabular-nums text-slate-600">0{index + 1}</span>
            </div>
            <h3 className="mt-7 max-w-[20ch] text-xl font-bold text-white sm:text-2xl">{item.title}</h3>
            <p className="mt-4 max-w-[49ch] leading-7 text-slate-400">{item.description}</p>
          </article>
        );
      })}
    </div>
    </ScrollReveal>
  </div>
</section>
  );
}
