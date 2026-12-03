import {
  Aperture,
  ArrowUpRight,
  Layers3,
  ScanSearch,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import type { NewInnerPageSectionContent } from "./types";

const icons = [
  Sparkles,
  Aperture,
  Layers3,
  WandSparkles,
  ScanSearch,
] as const;

export default function NewInnerPageWhat({
  content,
}: {
  content: NewInnerPageSectionContent;
}) {
  if (!content.enabled || !content.title || content.items.length === 0) {
    return null;
  }

  return (
    <section className="relative overflow-hidden bg-[#030906] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/30 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-32 top-16 size-96 rounded-full bg-emerald-400/[0.06] blur-[110px]"
        aria-hidden="true"
      />

      <div className="landing-wide-shell relative">
        <header className="grid gap-5 border-b border-white/10 pb-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-end lg:gap-16">
          <div>
            {content.eyebrow && (
              <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
                <span>{content.eyebrow}</span>
              </p>
            )}
            <h2 className="mt-4 max-w-4xl text-balance text-4xl font-black leading-[0.96] tracking-[-0.04em] sm:text-5xl lg:text-6xl">
              <span>{content.title}</span>
            </h2>
          </div>
          {content.description && (
            <p className="max-w-2xl text-base leading-7 text-slate-400 sm:text-lg sm:leading-8 lg:justify-self-end">
              <span>{content.description}</span>
            </p>
          )}
        </header>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-12">
          {content.items.map((item, index) => {
            const Icon = icons[index % icons.length];
            const widthClass =
              index === 0 || index === 3
                ? "xl:col-span-7"
                : "xl:col-span-5";

            return (
              <article
                key={item.title}
                className={`group relative min-h-64 overflow-hidden rounded-[1.5rem] border border-white/10 bg-[#07120d] p-6 transition duration-300 hover:-translate-y-1 hover:border-emerald-300/35 sm:p-8 ${widthClass}`}
              >
                <div
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_100%_0%,rgba(52,211,153,0.12),transparent_42%)] opacity-70"
                  aria-hidden="true"
                />
                <div className="relative flex h-full flex-col">
                  <div className="flex items-start justify-between gap-4">
                    <span className="grid size-11 place-items-center rounded-2xl border border-emerald-200/15 bg-emerald-300/[0.08] text-emerald-300">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <ArrowUpRight
                      className="size-5 text-slate-600 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-emerald-300"
                      aria-hidden="true"
                    />
                  </div>

                  <div className="mt-auto pt-12">
                    {item.label && (
                      <p className="text-[0.65rem] font-black uppercase tracking-[0.18em] text-emerald-300/70">
                        <span>{item.label}</span>
                      </p>
                    )}
                    <h3 className="mt-2 text-2xl font-black leading-tight tracking-[-0.03em] sm:text-3xl">
                      <span>{item.title}</span>
                    </h3>
                    <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
                      <span>{item.description}</span>
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
