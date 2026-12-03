import { MessageSquareText } from "lucide-react";
import Image from "next/image";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";
import { homeReadableHeader, homeSectionContainer } from "./layout";

export function CommentsSection({ content }: { content: AiPhotoEditorContent }) {
  return (
<section className="relative overflow-hidden border-y border-white/10 bg-[radial-gradient(circle_at_50%_0%,rgba(16,185,129,0.14),transparent_30%),linear-gradient(180deg,#030806_0%,#000000_100%)] py-16 text-white sm:py-20 lg:py-24">
  <div aria-hidden="true" className="absolute left-1/2 top-0 h-px w-[70%] -translate-x-1/2 bg-gradient-to-r from-transparent via-[#0c8b68]/35 to-transparent" />
  <div className={homeSectionContainer}>
    <ScrollReveal>
      <header className={homeReadableHeader}>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">
          {content.sections.comments.eyebrow}
        </p>
        <h2 className="mx-auto mt-4 max-w-[24ch] text-balance text-[clamp(1.85rem,3.4vw,3.25rem)] font-bold leading-[1.08] text-white">
          {content.sections.comments.title}
        </h2>
        <p className="mx-auto mt-5 max-w-[60ch] text-pretty text-base leading-8 text-slate-400 sm:text-lg">
          {content.sections.comments.description}
        </p>
      </header>
    </ScrollReveal>
  </div>

  <ScrollReveal delay={80}>
    <div className="relative mt-10 overflow-hidden [--gap:1.25rem] [mask-image:linear-gradient(to_right,transparent,black_7%,black_93%,transparent)]">
      <div className="flex w-max gap-[var(--gap)] hover:[&_*]:[animation-play-state:paused]">
        {[0, 1].map((groupIndex) => (
          <div
            key={groupIndex}
            aria-hidden={groupIndex === 1}
            className="phototea-comments-marquee flex shrink-0 gap-[var(--gap)]"
          >
            {content.sections.comments.items.map((item) => (
              <article
                key={`${groupIndex}-${item.name}`}
                className="flex min-h-[330px] w-[min(78vw,21rem)] shrink-0 flex-col rounded-2xl border border-white/10 bg-[#07100d]/95 p-5 shadow-[0_18px_55px_rgba(21,53,43,0.08)] sm:w-[23rem] sm:p-6"
              >
                <div className="flex items-center justify-between gap-4">
                  <span className="flex size-9 items-center justify-center rounded-full bg-[#0b211a] text-emerald-300">
                    <MessageSquareText aria-hidden="true" className="size-[18px]" />
                  </span>
                  <span className="rounded-full border border-white/10 bg-[#0b100e] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    {content.sections.comments.item_label}
                  </span>
                </div>
                <blockquote className="mt-6 flex-1 text-pretty text-[15px] leading-7 text-slate-300 sm:text-base sm:leading-8">
                  “{item.quote}”
                </blockquote>
                <footer className="mt-6 flex min-w-0 items-center gap-3 border-t border-white/10 pt-4">
                  <Image
                    src={item.avatar}
                    alt={item.avatar_alt}
                    width={48}
                    height={48}
                    className="size-12 shrink-0 rounded-full object-cover ring-2 ring-white shadow-md"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-bold text-white">{item.name}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-400 sm:text-sm">{item.role}</p>
                  </div>
                </footer>
              </article>
            ))}
          </div>
        ))}
      </div>
    </div>
  </ScrollReveal>

  <div className={homeSectionContainer}>

    <ScrollReveal delay={120}>
      <p className="mx-auto mt-7 max-w-[70ch] text-center text-xs leading-6 text-slate-500">
        {content.sections.comments.disclosure}
      </p>
    </ScrollReveal>
</div>
</section>
  );
}
