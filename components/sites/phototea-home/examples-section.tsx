import { ArrowUpRight, ChevronDown } from "lucide-react";
import { AutoBeforeAfter } from "@/components/blocks/ai-photo-editor-page/auto-before-after";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { cn } from "@/lib/utils";
import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";
import { homeReadableHeader, homeSectionContainer } from "./layout";

export function ExamplesSection({ content }: { content: AiPhotoEditorContent }) {
  return (
<section className="overflow-hidden bg-[#07100d] py-16 sm:py-20 lg:py-24">
  <div className={homeSectionContainer}>
    <ScrollReveal>
    <header className={homeReadableHeader}>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">
        {content.sections.examples.eyebrow}
      </p>
      <h2 className="mx-auto mt-4 max-w-[24ch] text-balance text-[clamp(1.85rem,3.4vw,3.25rem)] font-bold leading-[1.08] text-white">
        {content.sections.examples.title}
      </h2>
      <p className="mx-auto mt-5 max-w-[58ch] text-pretty text-base leading-8 text-slate-400 sm:text-lg">
        {content.sections.examples.description}
      </p>
    </header>
    </ScrollReveal>

    <div className="mt-14 space-y-16 lg:mt-20 lg:space-y-24">
      {content.sections.examples.items.map((item, index) => (
        <ScrollReveal key={item.title} delay={Math.min(index * 70, 210)}>
        <article
          className="grid min-w-0 items-center gap-8 lg:grid-cols-12 lg:gap-10 xl:gap-14"
        >
          <div
            className={cn(
              "group relative aspect-[16/10] min-w-0 overflow-hidden rounded-3xl bg-[#0b100e] lg:col-span-7",
              index % 2 === 1 && "lg:order-2",
            )}
          >
            <AutoBeforeAfter
              beforeImage={item.before_image}
              beforeAlt={item.before_image_alt}
              afterImage={item.after_image}
              afterAlt={item.after_image_alt}
              beforeLabel={content.sections.examples.before_label}
              afterLabel={content.sections.examples.after_label}
              comparisonLabel={`${content.sections.examples.comparison_label}: ${item.title}`}
            />
            <span className="pointer-events-none absolute bottom-4 left-4 z-40 rounded-full bg-[#07100d]/95 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.12em] text-emerald-300 shadow-sm">
              {item.label}
            </span>
            <span className="pointer-events-none absolute bottom-4 right-4 z-40 flex size-11 items-center justify-center rounded-full bg-[#0f3d31] text-sm font-bold tabular-nums text-white">
              0{index + 1}
            </span>
          </div>
          <div
            className={cn(
              "min-w-0 lg:col-span-5",
              index % 2 === 1 && "lg:order-1",
            )}
          >
            <p className="text-xs font-bold uppercase text-emerald-300">{item.label}</p>
            <h3 className="mt-3 max-w-[18ch] text-balance text-3xl font-bold leading-tight text-white sm:text-4xl">{item.title}</h3>
            <p className="mt-5 max-w-[46ch] text-pretty text-base leading-7 text-slate-400 sm:text-lg sm:leading-8">{item.description}</p>
            <details className="group mt-6 border-y border-white/10">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 py-3 text-sm font-bold text-emerald-300 marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0c8b68] [&::-webkit-details-marker]:hidden">
                <span>{content.sections.examples.prompt_label}</span>
                <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180" />
              </summary>
              <p className="pb-5 text-pretty text-sm leading-7 text-slate-300">{item.prompt}</p>
            </details>
            <a
              href="#editor"
              className="mt-5 inline-flex min-h-11 w-fit items-center gap-2 text-sm font-bold text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0c8b68] focus-visible:ring-offset-4"
            >
              <span>{content.sections.examples.cta}</span>
              <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0" />
            </a>
          </div>
        </article>
        </ScrollReveal>
      ))}
    </div>
  </div>
</section>
  );
}
