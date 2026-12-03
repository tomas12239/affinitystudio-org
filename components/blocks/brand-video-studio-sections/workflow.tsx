import { Check, MoveRight } from "lucide-react";
import type { BrandVideoSectionContent } from "@/components/blocks/brand-video-sections/types";

export default function BrandVideoStudioWorkflow({
  content,
}: {
  content: BrandVideoSectionContent;
}) {
  if (!content.enabled || !content.title || content.items.length === 0) {
    return null;
  }

  return (
    <section className="relative overflow-hidden bg-black px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-80 w-[70rem] -translate-x-1/2 rounded-full bg-emerald-400/[0.06] blur-[130px]"
        aria-hidden="true"
      />
      <div className="landing-wide-shell relative">
        <header className="mx-auto max-w-5xl text-center">
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              <span>{content.eyebrow}</span>
            </p>
          )}
          <h2 className="mt-3 text-balance text-3xl font-black leading-[1] tracking-[-0.04em] sm:text-4xl lg:text-5xl">
            <span>{content.title}</span>
          </h2>
          {content.description && (
            <p className="mx-auto mt-4 max-w-3xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
              <span>{content.description}</span>
            </p>
          )}
        </header>

        <ol className="mt-10 grid gap-3 sm:grid-cols-2 xl:grid-cols-4 xl:gap-0">
          {content.items.map((item, index) => (
            <li
              key={`${item.title}-${index}`}
              className="group relative min-w-0 border border-white/10 bg-[#06100c] p-5 first:rounded-t-[1.5rem] last:rounded-b-[1.5rem] sm:rounded-[1.5rem] sm:p-6 xl:rounded-none xl:border-r-0 xl:first:rounded-l-[1.5rem] xl:first:rounded-tr-none xl:last:rounded-r-[1.5rem] xl:last:rounded-bl-none xl:last:border-r"
            >
              <div className="flex items-center justify-between gap-4">
                <span className="flex size-11 items-center justify-center rounded-full bg-emerald-300 text-sm font-black text-[#03110b]">
                  <span>{String(index + 1).padStart(2, "0")}</span>
                </span>
                {index < content.items.length - 1 && (
                  <MoveRight
                    className="hidden size-5 text-emerald-300/35 xl:block"
                    aria-hidden="true"
                  />
                )}
              </div>
              {item.label && (
                <p className="mt-7 text-[0.68rem] font-black uppercase tracking-[0.18em] text-emerald-300/65">
                  <span>{item.label}</span>
                </p>
              )}
              <h3 className="mt-2 text-lg font-black leading-tight tracking-[-0.03em] sm:text-xl">
                <span>{item.title}</span>
              </h3>
              <p className="mt-3 text-sm leading-6 text-slate-400">
                <span>{item.description}</span>
              </p>
              <Check className="mt-6 size-4 text-emerald-300/70" aria-hidden="true" />
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
