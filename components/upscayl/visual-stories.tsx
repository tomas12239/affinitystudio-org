import { ArrowUpRight, Check } from "lucide-react";
import type { UpscaylVisualStoriesContent } from "./types";

function StaticComparison({
  beforeSrc,
  afterSrc,
  beforeOverlaySrc,
  beforeAlt,
  afterAlt,
  beforeLabel,
  afterLabel,
}: {
  beforeSrc: string;
  afterSrc: string;
  beforeOverlaySrc?: string;
  beforeAlt: string;
  afterAlt: string;
  beforeLabel: string;
  afterLabel: string;
}) {
  return (
    <figure className="relative aspect-[4/3] overflow-hidden rounded-[1.4rem] border border-white/10 bg-[#030806] shadow-[0_26px_90px_rgba(0,0,0,0.42)] sm:aspect-[16/11] sm:rounded-[1.75rem]">
      <div className="absolute inset-y-0 left-0 w-1/2 overflow-hidden">
        <img
          src={beforeSrc}
          alt={beforeAlt}
          loading="lazy"
          decoding="async"
          className="absolute inset-y-0 left-0 h-full w-[200%] max-w-none object-cover"
        />
        {beforeOverlaySrc && (
          <img
            src={beforeOverlaySrc}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            className="pointer-events-none absolute inset-y-0 left-0 h-full w-[200%] max-w-none object-cover"
          />
        )}
        <figcaption className="absolute bottom-3 left-3 rounded-full border border-white/15 bg-black/70 px-3 py-1.5 text-[0.65rem] font-black uppercase tracking-[0.14em] text-white backdrop-blur-md sm:bottom-5 sm:left-5">
          {beforeLabel}
        </figcaption>
      </div>

      <div className="absolute inset-y-0 right-0 w-1/2 overflow-hidden">
        <img
          src={afterSrc}
          alt={afterAlt}
          loading="lazy"
          decoding="async"
          className="absolute inset-y-0 right-0 h-full w-[200%] max-w-none object-cover"
        />
        <figcaption className="absolute bottom-3 right-3 rounded-full border border-emerald-200/20 bg-emerald-950/80 px-3 py-1.5 text-[0.65rem] font-black uppercase tracking-[0.14em] text-emerald-200 backdrop-blur-md sm:bottom-5 sm:right-5">
          {afterLabel}
        </figcaption>
      </div>

      <div
        className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-white/80 shadow-[0_0_22px_rgba(255,255,255,0.35)]"
        aria-hidden="true"
      >
        <span className="absolute left-1/2 top-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white/30 bg-[#07100d] text-emerald-200 shadow-xl">
          <span className="text-sm font-black">↔</span>
        </span>
      </div>
    </figure>
  );
}

export default function UpscaylVisualStories({
  content,
}: {
  content: UpscaylVisualStoriesContent;
}) {
  if (!content.title || content.items.length === 0) return null;

  return (
    <section
      aria-labelledby="upscayl-visual-stories-title"
      className="relative overflow-hidden bg-black px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-28"
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/25 to-transparent"
        aria-hidden="true"
      />

      <div className="landing-wide-shell">
        <header className="mx-auto w-full text-center">
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              {content.eyebrow}
            </p>
          )}
          <h2
            id="upscayl-visual-stories-title"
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

        <div className="mt-12 space-y-16 sm:mt-16 sm:space-y-24 lg:space-y-32">
          {content.items.map((item, index) => {
            const imageFirst = index % 2 === 0;

            return (
              <article
                key={item.title}
                className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14 xl:gap-20"
              >
                <div className={imageFirst ? "" : "lg:order-2"}>
                  <StaticComparison
                    beforeSrc={item.before_src}
                    afterSrc={item.after_src}
                    beforeOverlaySrc={item.before_overlay_src}
                    beforeAlt={item.before_alt}
                    afterAlt={item.after_alt}
                    beforeLabel={content.before_label}
                    afterLabel={content.after_label}
                  />
                </div>

                <div className={imageFirst ? "" : "lg:order-1"}>
                  <p className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-emerald-300">
                    {item.eyebrow}
                    <ArrowUpRight className="size-4" aria-hidden="true" />
                  </p>
                  <h3 className="mt-4 max-w-2xl text-balance text-3xl font-black leading-[1.02] tracking-[-0.035em] text-white sm:text-4xl lg:text-5xl">
                    {item.title}
                  </h3>
                  <p className="mt-5 max-w-2xl text-base leading-7 text-slate-400 sm:text-lg sm:leading-8">
                    {item.description}
                  </p>

                  <ul className="mt-6 grid gap-3 sm:grid-cols-2">
                    {item.facts.map((fact) => (
                      <li
                        key={fact}
                        className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.025] px-4 py-3 text-sm leading-6 text-slate-300"
                      >
                        <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-emerald-300/10 text-emerald-300">
                          <Check className="size-3.5" aria-hidden="true" />
                        </span>
                        {fact}
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
