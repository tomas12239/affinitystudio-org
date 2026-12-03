import { ArrowUpRight, Building2, Camera, Megaphone, ShoppingBag, Sparkles } from "lucide-react";
import Image from "next/image";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import { cn } from "@/lib/utils";
import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";
import { homeSectionContainer } from "./layout";

const useCaseIcons = [ShoppingBag, Camera, Building2, Megaphone];
const useCaseImages = [
  "/imgs/phototea-home/examples/product-surface-after.webp",
  "/imgs/phototea-home/examples/portrait-space-after.webp",
  "/imgs/phototea-home/examples/travel-cleanup-after.webp",
  "/imgs/image-enhancer/image-enhancer-architecture.webp",
];

export function UseCasesSection({ content }: { content: AiPhotoEditorContent }) {
  return (
    <section className="relative overflow-hidden border-y border-white/10 bg-black py-16 text-white sm:py-20 lg:py-24">
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#d48c45]/50 to-transparent" />
      <div className={cn(homeSectionContainer, "max-w-[1280px]")}>
        <ScrollReveal>
          <header className="mx-auto max-w-[900px] text-center">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">
              {content.sections.use_cases.eyebrow}
            </p>
            <h2 className="mx-auto mt-4 max-w-[17ch] text-balance text-[clamp(2.1rem,4vw,4rem)] font-bold leading-[1.02] text-white">
              {content.sections.use_cases.title}
            </h2>
            <p className="mx-auto mt-5 max-w-[58ch] text-pretty text-base leading-8 text-slate-400 sm:text-lg">
              {content.sections.use_cases.description}
            </p>
          </header>
        </ScrollReveal>

        <ScrollReveal delay={90}>
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:gap-6">
            {content.sections.use_cases.items.map((item, index) => {
              const Icon = useCaseIcons[index] || Sparkles;
              const image = useCaseImages[index] || useCaseImages[0];

              return (
                <article
                  key={item.title}
                  className="group min-w-0 overflow-hidden rounded-lg border border-white/10 bg-[#07100d] shadow-[0_18px_60px_rgba(20,45,36,0.07)] transition duration-300 hover:-translate-y-1 hover:border-emerald-300/30 hover:shadow-[0_22px_76px_rgba(20,45,36,0.1)]"
                >
                  <div className="relative aspect-[16/10] overflow-hidden bg-[#0b100e]">
                    <Image
                      src={image}
                      alt={item.description}
                      fill
                      unoptimized
                      sizes="(max-width: 767px) 100vw, 560px"
                      className="object-cover transition duration-500 group-hover:scale-[1.035]"
                    />
                    <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-3 p-4">
                      <span className="flex size-10 items-center justify-center rounded-full bg-[#07100d]/95 text-emerald-300 shadow-sm">
                        <Icon aria-hidden="true" className="size-5" />
                      </span>
                      <span className="rounded-full bg-[#f4c36a] px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#231a08] shadow-sm">
                        {item.label}
                      </span>
                    </div>
                  </div>
                  <div className="grid min-h-[260px] grid-rows-[auto_1fr_auto] p-5 sm:p-6">
                    <div className="flex items-center gap-4">
                      <span className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">
                        0{index + 1}
                      </span>
                      <span aria-hidden="true" className="h-px flex-1 bg-white/10" />
                    </div>
                    <div className="mt-5">
                      <h3 className="text-balance text-2xl font-bold leading-[1.08] text-white sm:text-3xl">
                        {item.title}
                      </h3>
                      <p className="mt-4 max-w-[50ch] text-pretty text-base leading-7 text-slate-400">
                        {item.description}
                      </p>
                    </div>
                    <a
                      href="#editor"
                      className="mt-6 inline-flex min-h-10 w-fit items-center gap-2 text-sm font-bold text-emerald-300 transition-colors hover:text-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0c8b68] focus-visible:ring-offset-4"
                    >
                      <span>{content.sections.examples.cta}</span>
                      <ArrowUpRight aria-hidden="true" className="size-4" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
