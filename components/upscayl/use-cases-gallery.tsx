import { ArrowUpRight } from "lucide-react";
import type { UpscaylUseCasesContent } from "./types";

const cardSpans = [
  "sm:col-span-2 lg:col-span-7",
  "lg:col-span-5",
  "lg:col-span-4",
  "sm:col-span-2 lg:col-span-8",
  "lg:col-span-6",
  "lg:col-span-6",
  "lg:col-span-5",
  "lg:col-span-7",
] as const;

export default function UpscaylUseCasesGallery({
  content,
}: {
  content: UpscaylUseCasesContent;
}) {
  if (!content.title || content.items.length === 0) return null;

  return (
    <section
      aria-labelledby="upscayl-use-cases-title"
      className="relative overflow-hidden bg-[#06100d] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24"
    >
      <div
        className="pointer-events-none absolute right-[-12rem] top-[-10rem] size-[34rem] rounded-full bg-emerald-400/[0.055] blur-[110px]"
        aria-hidden="true"
      />

      <div className="landing-wide-shell relative z-10">
        <header className="grid gap-5 border-b border-emerald-100/10 pb-8 lg:grid-cols-[1fr_0.7fr] lg:items-end lg:gap-12">
          <div>
            {content.eyebrow && (
              <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
                {content.eyebrow}
              </p>
            )}
            <h2
              id="upscayl-use-cases-title"
              className="mt-4 max-w-4xl text-balance text-4xl font-black leading-[0.95] tracking-[-0.03em] text-white md:text-6xl"
            >
              {content.title}
            </h2>
          </div>
          {content.description && (
            <p className="max-w-2xl text-base leading-7 text-slate-400 sm:text-lg sm:leading-8 lg:justify-self-end">
              {content.description}
            </p>
          )}
        </header>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
          {content.items.map((item, index) => (
            <article
              key={item.title}
              className={`group relative min-h-[21rem] overflow-hidden rounded-[1.4rem] border border-white/10 bg-[#030806] sm:min-h-[24rem] ${cardSpans[index] || "lg:col-span-6"}`}
            >
              <img
                src={item.image_src}
                alt={item.image_alt}
                loading="lazy"
                decoding="async"
                className="absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-[1.035]"
              />
              <div
                className="absolute inset-0 bg-gradient-to-t from-black via-black/55 to-black/5"
                aria-hidden="true"
              />
              <div
                className="absolute inset-0 opacity-0 ring-1 ring-inset ring-emerald-300/40 transition group-hover:opacity-100"
                aria-hidden="true"
              />

              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
                <div className="flex items-center justify-between gap-4">
                  <span className="rounded-full border border-emerald-200/20 bg-emerald-950/65 px-3 py-1 text-[0.62rem] font-black uppercase tracking-[0.16em] text-emerald-200 backdrop-blur-md">
                    {item.tag}
                  </span>
                  <ArrowUpRight
                    className="size-5 text-emerald-300 transition-transform group-hover:-translate-y-1 group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-4 text-2xl font-black tracking-[-0.03em] text-white sm:text-3xl">
                  {item.title}
                </h3>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base sm:leading-7">
                  {item.description}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
