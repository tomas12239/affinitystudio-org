import { ArrowRight } from "lucide-react";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { defaultLocale } from "@/i18n/locale";
import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";
import { homeReadableHeader, homeSectionContainer } from "./layout";

function localizedHref(locale: string, href: string) {
  return locale.toLowerCase() === defaultLocale ? href : `/${locale.toLowerCase()}${href}`;
}

export function RelatedSection({ content, locale }: { content: AiPhotoEditorContent; locale: string }) {
  if (content.sections.related.items.length === 0) return null;
  return (
<section className="border-y border-white/10 bg-[#07100d] py-16 sm:py-20">
  <div className={homeSectionContainer}>
    <ScrollReveal>
    <header className={homeReadableHeader}>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">{content.sections.related.eyebrow}</p>
      <h2 className="mx-auto mt-4 max-w-[24ch] text-balance text-[clamp(1.85rem,3.4vw,3.25rem)] font-bold leading-[1.08] text-white">{content.sections.related.title}</h2>
      <p className="mx-auto mt-5 max-w-[58ch] leading-7 text-slate-400">{content.sections.related.description}</p>
    </header>
    </ScrollReveal>
    <ScrollReveal delay={90}>
    <div className="mt-10 grid min-w-0 divide-y divide-white/10 border-y border-white/10 md:grid-cols-3 md:divide-x md:divide-y-0">
      {content.sections.related.items.map((item) => (
        <a
          key={item.href}
          href={localizedHref(locale, item.href)}
          className="group min-w-0 px-1 py-7 transition hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0c8b68] md:px-7"
        >
          <h3 className="text-xl font-bold text-white">{item.title}</h3>
          <p className="mt-3 text-sm leading-7 text-slate-400">{item.description}</p>
          <span className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-emerald-300">
            <span>{item.cta}</span>
            <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:translate-x-1" />
          </span>
        </a>
      ))}
    </div>
    </ScrollReveal>
  </div>
</section>
  );
}
