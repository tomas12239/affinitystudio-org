import { CheckCircle2 } from "lucide-react";
import type { NewInnerPageSectionContent } from "./types";

export default function NewInnerPageWhy({
  content,
}: {
  content: NewInnerPageSectionContent;
}) {
  if (!content.enabled || !content.title || content.items.length === 0) {
    return null;
  }

  return (
    <section className="relative overflow-hidden bg-[#05100b] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-[28rem] w-[70rem] -translate-x-1/2 rounded-full bg-emerald-500/[0.06] blur-[130px]"
        aria-hidden="true"
      />

      <div className="landing-wide-shell relative grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-start lg:gap-16">
        <header className="lg:sticky lg:top-28">
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              <span>{content.eyebrow}</span>
            </p>
          )}
          <h2 className="mt-4 max-w-3xl text-balance text-4xl font-black leading-[0.96] tracking-[-0.04em] sm:text-5xl lg:text-6xl">
            <span>{content.title}</span>
          </h2>
          {content.description && (
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-400 sm:text-lg sm:leading-8">
              <span>{content.description}</span>
            </p>
          )}
        </header>

        <div className="grid gap-4 sm:grid-cols-2">
          {content.items.map((item, index) => (
            <article
              key={item.title}
              className={`rounded-[1.5rem] border border-white/10 bg-black/35 p-6 sm:p-7 ${
                index % 3 === 0 ? "sm:col-span-2" : ""
              }`}
            >
              <div className="flex items-start gap-4">
                <CheckCircle2
                  className="mt-0.5 size-5 shrink-0 text-emerald-300"
                  aria-hidden="true"
                />
                <div>
                  {item.label && (
                    <p className="text-[0.65rem] font-black uppercase tracking-[0.18em] text-emerald-300/65">
                      <span>{item.label}</span>
                    </p>
                  )}
                  <h3 className="mt-1 text-xl font-black tracking-[-0.025em] sm:text-2xl">
                    <span>{item.title}</span>
                  </h3>
                  <p className="mt-3 text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
                    <span>{item.description}</span>
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
