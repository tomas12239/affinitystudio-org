import { ArrowUpRight, ScanSearch } from "lucide-react";
import type { UpscaylComparisonContent } from "./types";

export default function UpscaylComparisonShowcase({
  content,
}: {
  content: UpscaylComparisonContent;
}) {
  if (!content.title || content.items.length === 0) return null;

  return (
    <section
      aria-labelledby="upscayl-comparison-title"
      className="relative overflow-hidden bg-[#020706] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24"
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/35 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute left-1/2 top-8 h-80 w-[54rem] -translate-x-1/2 rounded-full bg-emerald-500/[0.055] blur-[120px]"
        aria-hidden="true"
      />

      <div className="landing-wide-shell relative z-10">
        <header className="mx-auto w-full text-center">
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              {content.eyebrow}
            </p>
          )}
          <h2
            id="upscayl-comparison-title"
            className="mt-4 text-balance text-4xl font-black leading-[0.95] tracking-[-0.03em] text-white md:text-6xl"
          >
            {content.title}
          </h2>
          {content.description && (
            <p className="mx-auto mt-5 max-w-3xl text-base leading-7 text-slate-400 sm:text-lg sm:leading-8">
              {content.description}
            </p>
          )}
        </header>

        <div className="mt-10 grid gap-5 lg:mt-14 lg:grid-cols-2 lg:gap-6">
          {content.items.map((item) => (
            <article
              key={item.title}
              className="overflow-hidden rounded-[1.5rem] border border-white/10 bg-[#07100d] shadow-[0_24px_80px_rgba(0,0,0,0.35)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-6">
                <div>
                  <p className="text-[0.65rem] font-black uppercase tracking-[0.18em] text-emerald-300/70">
                    {item.category}
                  </p>
                  <h3 className="mt-1 text-xl font-black tracking-[-0.025em] text-white">
                    {item.title}
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/20 bg-emerald-300/[0.08] px-3 py-1.5 text-xs font-black text-emerald-200">
                  {item.scale}
                  <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </span>
              </div>

              <div className="grid gap-px bg-white/10 sm:grid-cols-2">
                <figure className="bg-[#030806]">
                  <div className="relative aspect-[4/3] overflow-hidden">
                    <img
                      src={item.before_src}
                      alt={item.before_alt}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 size-full object-cover"
                    />
                    {item.before_overlay_src && (
                      <img
                        src={item.before_overlay_src}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        decoding="async"
                        className="pointer-events-none absolute inset-0 size-full object-cover"
                      />
                    )}
                    <figcaption className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/70 px-3 py-1 text-[0.65rem] font-black uppercase tracking-[0.14em] text-white backdrop-blur-md">
                      {content.before_label}
                    </figcaption>
                  </div>
                  <div className="border-t border-white/10 px-4 py-3">
                    <p className="text-[0.65rem] font-black uppercase tracking-[0.14em] text-slate-500">
                      {content.source_label}
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-200">
                      {item.source_resolution}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {content.file_size_label}: {item.source_file_size}
                    </p>
                  </div>
                </figure>

                <figure className="bg-[#030806]">
                  <div className="relative aspect-[4/3] overflow-hidden">
                    <img
                      src={item.after_src}
                      alt={item.after_alt}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 size-full object-cover"
                    />
                    <figcaption className="absolute right-3 top-3 rounded-full border border-emerald-200/20 bg-emerald-950/80 px-3 py-1 text-[0.65rem] font-black uppercase tracking-[0.14em] text-emerald-200 backdrop-blur-md">
                      {content.after_label}
                    </figcaption>
                  </div>
                  <div className="border-t border-white/10 px-4 py-3">
                    <p className="text-[0.65rem] font-black uppercase tracking-[0.14em] text-emerald-300/60">
                      {content.output_label}
                    </p>
                    <p className="mt-1 text-sm font-bold text-white">
                      {item.output_resolution}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {content.file_size_label}: {item.output_file_size}
                    </p>
                  </div>
                </figure>
              </div>

              <div className="flex gap-3 px-4 py-4 sm:px-6">
                <ScanSearch
                  className="mt-0.5 size-4 shrink-0 text-emerald-300"
                  aria-hidden="true"
                />
                <p className="text-sm leading-6 text-slate-400">
                  <span className="font-bold text-slate-200">
                    {content.detail_label}:{" "}
                  </span>
                  {item.detail}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
