import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";
import { homeSectionContainer } from "./layout";

export function FinalCtaSection({ content }: { content: AiPhotoEditorContent }) {
  return (
<section className="border-t border-white/10 bg-[radial-gradient(circle_at_10%_20%,rgba(16,185,129,0.18),transparent_28%),radial-gradient(circle_at_90%_80%,rgba(16,185,129,0.10),transparent_24%),linear-gradient(135deg,#030806_0%,#000000_100%)] py-16 text-white sm:py-20">
  <ScrollReveal>
  <div className={`${homeSectionContainer} text-center`}>
    <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">{content.faq.cta_eyebrow}</p>
    <h2 className="mx-auto mt-4 max-w-[18ch] text-balance text-[clamp(1.85rem,3.4vw,3.25rem)] font-bold leading-[1.05]">{content.faq.cta_title}</h2>
    <p className="mx-auto mt-5 max-w-[58ch] text-base leading-8 text-slate-400 sm:text-lg">{content.faq.cta_description}</p>
    <Button asChild size="lg" className="mt-8 min-h-12 rounded-full bg-[#087457] px-7 font-bold text-white shadow-[0_16px_38px_rgba(8,116,87,0.22)] hover:bg-[#066148]">
      <a href="#editor">
        <span>{content.faq.cta_button}</span>
        <ArrowUpRight aria-hidden="true" className="ml-2 h-4 w-4" />
      </a>
    </Button>
  </div>
  </ScrollReveal>
</section>
  );
}
