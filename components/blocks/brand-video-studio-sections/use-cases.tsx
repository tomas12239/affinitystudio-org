import { ArrowDownRight } from "lucide-react";
import type { BrandVideoSectionContent } from "@/components/blocks/brand-video-sections/types";

export default function BrandVideoStudioUseCases({
  content,
}: {
  content: BrandVideoSectionContent;
}) {
  if (!content.enabled || !content.title || content.items.length === 0) {
    return null;
  }

  return (
    <section className="bg-[#020906] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div className="landing-wide-shell">
        <header className="grid gap-5 border-b border-white/10 pb-8 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,.7fr)] lg:items-end lg:gap-16">
          <div>
            {content.eyebrow && (
              <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
                <span>{content.eyebrow}</span>
              </p>
            )}
            <h2 className="mt-3 max-w-5xl text-balance text-3xl font-black leading-[1] tracking-[-0.04em] sm:text-4xl lg:text-5xl">
              <span>{content.title}</span>
            </h2>
          </div>
          {content.description && (
            <p className="max-w-2xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7 lg:justify-self-end">
              <span>{content.description}</span>
            </p>
          )}
        </header>

        <div className="divide-y divide-white/10">
          {content.items.map((item, index) => (
            <article
              key={`${item.title}-${index}`}
              className="group grid gap-4 py-7 sm:grid-cols-[5rem_minmax(0,.85fr)_minmax(0,1.15fr)_auto] sm:items-start sm:gap-6 sm:py-9"
            >
              <span className="text-3xl font-black tracking-[-0.05em] text-emerald-300/30 sm:text-4xl">
                <span>{String(index + 1).padStart(2, "0")}</span>
              </span>
              <div>
                {item.label && (
                  <p className="text-[0.68rem] font-black uppercase tracking-[0.18em] text-emerald-300/65">
                    <span>{item.label}</span>
                  </p>
                )}
                <h3 className="mt-1 text-xl font-black leading-tight tracking-[-0.03em] sm:text-2xl">
                  <span>{item.title}</span>
                </h3>
              </div>
              <p className="max-w-3xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
                <span>{item.description}</span>
              </p>
              <ArrowDownRight
                className="hidden size-5 text-emerald-300/45 transition group-hover:translate-x-0.5 group-hover:translate-y-0.5 sm:block"
                aria-hidden="true"
              />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
