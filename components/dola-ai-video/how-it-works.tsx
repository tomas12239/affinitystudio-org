import { ArrowDown, FileInput, SlidersHorizontal, Video } from "lucide-react";
import type { DolaAIVideoSectionContent } from "./types";

const stepIcons = [FileInput, SlidersHorizontal, Video];

export default function DolaAIVideoHowItWorks({
  content,
}: {
  content: DolaAIVideoSectionContent;
}) {
  if (!content.title && content.items.length === 0) return null;

  return (
    <section className="relative overflow-hidden bg-black px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-gradient-to-r from-transparent via-emerald-300/15 to-transparent" />
      <div className="landing-wide-shell">
        <header className="mx-auto max-w-3xl text-center">
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              {content.eyebrow}
            </p>
          )}
          {(content.title || content.title_accent) && (
            <h2 className="mt-4 text-balance text-4xl font-black leading-[0.95] tracking-[-0.03em] text-white md:text-6xl">
              {content.title}{" "}
              {content.title_accent && (
                <span className="text-emerald-300">{content.title_accent}</span>
              )}
            </h2>
          )}
          {content.description && (
            <p className="mt-4 text-lg leading-8 text-slate-400">
              {content.description}
            </p>
          )}
        </header>

        <div className="mt-12 grid gap-4 md:grid-cols-3 md:gap-0">
          {content.items.map((item, index) => {
            const Icon = stepIcons[index] || Video;
            return (
              <div
                key={`${item.title}-${index}`}
                className="relative flex min-h-64 flex-col border border-white/10 bg-[#07100e] p-6 first:rounded-t-3xl last:rounded-b-3xl md:border-r-0 md:first:rounded-l-3xl md:first:rounded-tr-none md:last:rounded-r-3xl md:last:rounded-bl-none md:last:border-r sm:p-8"
              >
                <div className="flex items-center justify-between">
                  <span className="text-5xl font-black tracking-[-0.06em] text-white/[0.07]">
                    0{index + 1}
                  </span>
                  <Icon className="size-6 text-emerald-300" />
                </div>
                <h3 className="mt-8 text-2xl font-black leading-tight">
                  {item.title}
                </h3>
                <p className="mt-3 text-sm leading-7 text-slate-400">
                  {item.description}
                </p>
                {index < content.items.length - 1 && (
                  <ArrowDown className="absolute -bottom-4 left-1/2 z-10 size-8 -translate-x-1/2 rounded-full border border-emerald-200/20 bg-black p-2 text-emerald-300 md:-right-4 md:bottom-auto md:left-auto md:top-1/2 md:-translate-y-1/2 md:translate-x-0 md:-rotate-90" />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
