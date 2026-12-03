import { ArrowRight } from "lucide-react";
import type { ModelVideoExamplesContent } from "./index";
import AutoplayVideo from "@/components/ui/autoplay-video";
import { getModelPageShowcaseVideos } from "@/lib/showcase-video-library";

const layoutClasses = [
  "col-start-1 row-start-1 row-span-3 sm:col-start-1 sm:row-start-1 sm:row-span-4 xl:col-start-1 xl:row-start-1 xl:row-span-3",
  "col-start-2 row-start-1 row-span-2 sm:col-start-2 sm:row-start-1 sm:row-span-3 xl:col-start-1 xl:row-start-4 xl:row-span-2",
  "col-start-2 row-start-3 row-span-3 sm:col-start-3 sm:row-start-1 sm:row-span-3 xl:col-start-2 xl:row-start-1 xl:row-span-2",
  "col-start-1 row-start-4 row-span-2 sm:col-start-2 sm:row-start-4 sm:row-span-2 xl:col-start-2 xl:row-start-3 xl:row-span-3",
  "col-start-1 row-start-6 row-span-3 sm:col-start-3 sm:row-start-4 sm:row-span-2 xl:col-start-3 xl:row-start-1 xl:row-span-3",
  "col-start-2 row-start-6 row-span-2 sm:col-start-1 sm:row-start-5 sm:row-span-3 xl:col-start-3 xl:row-start-4 xl:row-span-2",
  "col-start-2 row-start-8 row-span-3 sm:col-start-2 sm:row-start-6 sm:row-span-2 xl:col-start-4 xl:row-start-1 xl:row-span-2",
  "col-start-1 row-start-9 row-span-2 sm:col-start-3 sm:row-start-6 sm:row-span-2 xl:col-start-4 xl:row-start-3 xl:row-span-3",
  "col-start-1 row-start-11 row-span-2 sm:col-start-1 sm:row-start-8 sm:row-span-4 xl:col-start-1 xl:row-start-6 xl:row-span-2",
  "col-start-2 row-start-11 row-span-3 sm:col-start-2 sm:row-start-8 sm:row-span-3 xl:col-start-1 xl:row-start-8 xl:row-span-3",
  "col-start-2 row-start-14 row-span-2 sm:col-start-3 sm:row-start-8 sm:row-span-3 xl:col-start-2 xl:row-start-6 xl:row-span-3",
  "col-start-1 row-start-13 row-span-3 sm:col-start-1 sm:row-start-12 sm:row-span-3 xl:col-start-2 xl:row-start-9 xl:row-span-2",
  "col-start-1 row-start-16 row-span-2 sm:col-start-2 sm:row-start-11 sm:row-span-2 xl:col-start-3 xl:row-start-6 xl:row-span-2",
  "col-start-2 row-start-16 row-span-3 sm:col-start-3 sm:row-start-11 sm:row-span-2 xl:col-start-3 xl:row-start-8 xl:row-span-3",
  "col-start-2 row-start-19 row-span-2 sm:col-start-2 sm:row-start-13 sm:row-span-2 xl:col-start-4 xl:row-start-6 xl:row-span-3",
  "col-start-1 row-start-18 row-span-3 sm:col-start-3 sm:row-start-13 sm:row-span-2 xl:col-start-4 xl:row-start-9 xl:row-span-2",
] as const;

export default function StaticModelVideoExamples({
  content,
  generatorHref,
  mediaOffset = 0,
}: {
  content: ModelVideoExamplesContent;
  generatorHref: `#${string}`;
  mediaOffset?: number;
}) {
  if (!content.title || content.items.length === 0) return null;
  const mediaItems = getModelPageShowcaseVideos(
    mediaOffset,
    layoutClasses.length,
  );
  const items = mediaItems.map((mediaItem, index) => {
    const localizedItem = content.items[index];

    return localizedItem
      ? {
          ...mediaItem,
          title: localizedItem.title,
          category: localizedItem.category,
          prompt: localizedItem.prompt,
        }
      : mediaItem;
  });

  return (
    <section
      aria-labelledby="model-video-examples-title"
      className="relative overflow-hidden bg-[#020706] px-3 py-14 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24"
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/35 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-[30rem] w-[70rem] -translate-x-1/2 rounded-full bg-emerald-500/[0.055] blur-[130px]"
        aria-hidden="true"
      />

      <div className="landing-wide-shell relative z-10">
        <header className="mb-8 border-b border-white/10 pb-7 sm:mb-10 sm:pb-9 lg:flex lg:items-end lg:justify-between lg:gap-12">
          <div className="max-w-4xl">
            {content.eyebrow && (
              <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
                <span>{content.eyebrow}</span>
              </p>
            )}
            <h2
              id="model-video-examples-title"
              className="mt-3 text-balance text-3xl font-black leading-[1] tracking-[-0.04em] sm:text-4xl lg:text-5xl"
            >
              <span>{content.title}</span>
            </h2>
          </div>

          {content.description && (
            <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7 lg:mt-0 lg:text-right">
              <span>{content.description}</span>
            </p>
          )}
        </header>

        <div className="grid grid-cols-2 grid-rows-[repeat(20,minmax(0,5.75rem))] gap-2.5 sm:grid-cols-3 sm:grid-rows-[repeat(14,minmax(0,7rem))] sm:gap-4 xl:grid-cols-4 xl:grid-rows-[repeat(10,minmax(0,9rem))]">
          {items.map((item, index) => (
            <article
              key={item.id}
              className={`group relative flex h-full flex-col overflow-hidden rounded-[1.1rem] border border-white/10 bg-[#07100c] shadow-[0_20px_60px_rgba(0,0,0,0.3)] transition duration-500 hover:-translate-y-1 hover:border-emerald-300/30 hover:shadow-[0_28px_80px_rgba(0,0,0,0.5)] sm:rounded-[1.4rem] ${layoutClasses[index]}`}
            >
              <div className="relative min-h-0 w-full flex-1">
                <AutoplayVideo
                  className="absolute inset-0 h-full w-full object-cover"
                  src={item.videoUrl}
                  poster={item.posterUrl}
                  aria-label={`${content.play_label}: ${item.title}`}
                />
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/20"
                  aria-hidden="true"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-8 p-3 sm:p-5">
                  <span className="inline-flex rounded-full border border-white/15 bg-black/35 px-2 py-1 text-[0.55rem] font-black uppercase tracking-[0.14em] text-emerald-100/80 backdrop-blur-md sm:px-2.5 sm:text-[0.62rem]">
                    <span>{item.category}</span>
                  </span>
                  <h3 className="mt-2 text-sm font-black leading-tight tracking-[-0.025em] text-white sm:text-lg">
                    <span>{item.title}</span>
                  </h3>
                </div>
              </div>

              <a
                href={generatorHref}
                aria-label={`${content.create_label}: ${item.title}`}
                className="flex h-11 w-full items-center justify-center gap-2 border-t border-white/10 px-3 text-xs font-bold text-slate-400 transition hover:bg-white/[0.035] hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-300 sm:h-12 sm:text-sm"
              >
                <span>{content.create_label}</span>
                <ArrowRight
                  className="size-3.5 transition-transform group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
