import { Aperture, Focus, ScanLine, Sparkles } from "lucide-react";
import type { BrandVideoSectionContent } from "@/components/blocks/brand-video-sections/types";

const icons = [Aperture, Focus, ScanLine, Sparkles] as const;

export default function BrandVideoStudioCapabilities({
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
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/35 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -left-32 top-1/3 size-80 rounded-full bg-emerald-400/[0.07] blur-[120px]"
        aria-hidden="true"
      />

      <div className="landing-wide-shell relative">
        <header className="max-w-5xl">
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              <span>{content.eyebrow}</span>
            </p>
          )}
          <h2 className="mt-3 text-balance text-3xl font-black leading-[1] tracking-[-0.04em] sm:text-4xl lg:text-5xl">
            <span>{content.title}</span>
          </h2>
          {content.description && (
            <p className="mt-5 max-w-3xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
              <span>{content.description}</span>
            </p>
          )}
        </header>

        <div className="mt-10 grid gap-3 md:grid-cols-2 lg:grid-cols-12 lg:gap-4">
          {content.items.map((item, index) => {
            const Icon = icons[index % icons.length];
            const widthClass =
              index === 0 || index === 3 ? "lg:col-span-7" : "lg:col-span-5";

            return (
              <article
                key={`${item.title}-${index}`}
                className={`group relative min-h-[16rem] overflow-hidden rounded-[1.6rem] border border-white/10 bg-[#06110d] p-5 transition duration-300 hover:border-emerald-300/35 sm:p-7 ${widthClass}`}
              >
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-emerald-300/[0.055] to-transparent opacity-0 transition group-hover:opacity-100"
                  aria-hidden="true"
                />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-center justify-between gap-5">
                    <span className="flex size-11 items-center justify-center rounded-2xl border border-emerald-300/20 bg-emerald-300/10 text-emerald-300">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-black tracking-[0.18em] text-white/20">
                      <span>{String(index + 1).padStart(2, "0")}</span>
                    </span>
                  </div>
                  {item.label && (
                    <p className="mt-8 text-[0.68rem] font-black uppercase tracking-[0.18em] text-emerald-300/70">
                      <span>{item.label}</span>
                    </p>
                  )}
                  <h3 className="mt-2 max-w-xl text-xl font-black leading-tight tracking-[-0.03em] sm:text-2xl">
                    <span>{item.title}</span>
                  </h3>
                  <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
                    <span>{item.description}</span>
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
