import { Aperture, Clapperboard, ScanLine, WandSparkles } from "lucide-react";
import type { BrandVideoSectionContent } from "./types";

const icons = [Aperture, ScanLine, Clapperboard, WandSparkles] as const;

export default function BrandVideoCapabilities({
  content,
}: {
  content: BrandVideoSectionContent;
}) {
  if (!content.enabled || !content.title || content.items.length === 0) {
    return null;
  }

  return (
    <section className="relative overflow-hidden bg-black px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div className="pointer-events-none absolute right-0 top-0 h-80 w-80 rounded-full bg-emerald-400/[0.07] blur-[110px]" aria-hidden="true" />
      <div className="landing-wide-shell relative">
        <header className="grid gap-5 border-b border-white/10 pb-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(18rem,.75fr)] lg:items-end lg:gap-14">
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

        <div className="mt-7 grid gap-3 sm:grid-cols-2 lg:gap-4">
          {content.items.map((item, index) => {
            const Icon = icons[index % icons.length];
            return (
              <article key={`${item.title}-${index}`} className="group relative min-h-[15rem] overflow-hidden rounded-[1.5rem] border border-white/10 bg-[#06110d] p-5 transition duration-300 hover:border-emerald-300/35 sm:p-7">
                <div className="flex items-start justify-between gap-5">
                  <div className="flex size-11 items-center justify-center rounded-2xl border border-emerald-300/20 bg-emerald-300/10 text-emerald-300">
                    <Icon className="size-5" aria-hidden="true" />
                  </div>
                  <span className="text-4xl font-black tracking-[-0.05em] text-white/[0.055] transition group-hover:text-emerald-300/10">
                    <span>{String(index + 1).padStart(2, "0")}</span>
                  </span>
                </div>
                {item.label && (
                  <p className="mt-7 text-[0.68rem] font-black uppercase tracking-[0.18em] text-emerald-300/75">
                    <span>{item.label}</span>
                  </p>
                )}
                <h3 className="mt-2 text-xl font-black leading-tight tracking-[-0.03em] sm:text-2xl">
                  <span>{item.title}</span>
                </h3>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
                  <span>{item.description}</span>
                </p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
