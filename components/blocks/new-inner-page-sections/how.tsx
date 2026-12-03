import { ArrowDown, Check } from "lucide-react";
import type { NewInnerPageSectionContent } from "./types";

export default function NewInnerPageHow({
  content,
}: {
  content: NewInnerPageSectionContent;
}) {
  if (!content.enabled || !content.title || content.items.length === 0) {
    return null;
  }

  return (
    <section className="relative overflow-hidden bg-black px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div className="landing-wide-shell">
        <header className="mx-auto w-full text-center">
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              <span>{content.eyebrow}</span>
            </p>
          )}
          <h2 className="mt-4 text-balance text-4xl font-black leading-[0.96] tracking-[-0.04em] text-white md:text-[clamp(2rem,3vw,3.75rem)] xl:whitespace-nowrap">
            <span>{content.title}</span>
          </h2>
          {content.description && (
            <p className="mx-auto mt-5 max-w-3xl text-base leading-7 text-slate-400 sm:text-lg sm:leading-8">
              <span>{content.description}</span>
            </p>
          )}
        </header>

        <ol className="relative mx-auto mt-12 max-w-6xl space-y-4 sm:mt-14 lg:grid lg:grid-cols-4 lg:gap-4 lg:space-y-0">
          {content.items.map((item, index) => (
            <li
              key={item.title}
              className="group relative rounded-[1.4rem] border border-white/10 bg-[#06100c] p-5 sm:p-6"
            >
              <div className="flex items-center justify-between gap-4">
                <span className="grid size-10 place-items-center rounded-full bg-emerald-300 text-sm font-black text-[#03100a]">
                  <span>{String(index + 1).padStart(2, "0")}</span>
                </span>
                {index < content.items.length - 1 && (
                  <ArrowDown
                    className="size-5 text-emerald-300/45 lg:-mr-7 lg:rotate-[-90deg]"
                    aria-hidden="true"
                  />
                )}
              </div>
              <h3 className="mt-8 text-xl font-black tracking-[-0.025em] sm:text-2xl">
                <span>{item.title}</span>
              </h3>
              <p className="mt-3 text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
                <span>{item.description}</span>
              </p>
              <Check
                className="mt-6 size-4 text-emerald-300/55"
                aria-hidden="true"
              />
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
