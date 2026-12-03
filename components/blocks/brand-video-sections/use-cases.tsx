import { ArrowUpRight } from "lucide-react";
import type { BrandVideoSectionContent } from "./types";

export default function BrandVideoUseCases({
  content,
}: {
  content: BrandVideoSectionContent;
}) {
  if (!content.enabled || !content.title || content.items.length === 0) {
    return null;
  }

  return (
    <section className="bg-[#020806] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div className="landing-wide-shell grid gap-10 lg:grid-cols-[minmax(17rem,.72fr)_minmax(0,1.28fr)] lg:gap-16">
        <header className="lg:sticky lg:top-24 lg:self-start">
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              <span>{content.eyebrow}</span>
            </p>
          )}
          <h2 className="mt-3 max-w-3xl text-balance text-3xl font-black leading-[1] tracking-[-0.04em] sm:text-4xl lg:text-5xl">
            <span>{content.title}</span>
          </h2>
          {content.description && (
            <p className="mt-5 max-w-xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
              <span>{content.description}</span>
            </p>
          )}
        </header>

        <div className="divide-y divide-white/10 border-y border-white/10">
          {content.items.map((item, index) => (
            <article key={`${item.title}-${index}`} className="group grid gap-3 py-6 sm:grid-cols-[4.5rem_minmax(0,1fr)_auto] sm:items-start sm:gap-5 sm:py-8">
              <div className="flex items-center justify-between sm:block">
                <span className="text-xs font-black tracking-[0.16em] text-emerald-300/65">
                  <span>{String(index + 1).padStart(2, "0")}</span>
                </span>
                <ArrowUpRight className="size-5 text-emerald-300 sm:hidden" aria-hidden="true" />
              </div>
              <div>
                {item.label && (
                  <p className="text-[0.68rem] font-black uppercase tracking-[0.17em] text-emerald-100/45">
                    <span>{item.label}</span>
                  </p>
                )}
                <h3 className="mt-1 text-xl font-black leading-tight tracking-[-0.03em] sm:text-2xl">
                  <span>{item.title}</span>
                </h3>
                <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
                  <span>{item.description}</span>
                </p>
              </div>
              <ArrowUpRight className="mt-1 hidden size-5 text-emerald-300/55 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 sm:block" aria-hidden="true" />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
