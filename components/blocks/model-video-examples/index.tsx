"use client";

import VideoExampleCard from "./video-example-card";
import { getModelPageShowcaseVideos } from "@/lib/showcase-video-library";

export type ModelVideoExampleItem = {
  title: string;
  category: string;
  prompt: string;
};

export type ModelVideoExamplesContent = {
  eyebrow?: string;
  title: string;
  description?: string;
  play_label: string;
  create_label: string;
  items: ModelVideoExampleItem[];
};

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

export default function ModelVideoExamples({
  content,
  mediaOffset = 0,
}: {
  content: ModelVideoExamplesContent;
  mediaOffset?: number;
}) {
  if (!content.title || content.items.length === 0) return null;

  const items = getModelPageShowcaseVideos(mediaOffset, layoutClasses.length);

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
                {content.eyebrow}
              </p>
            )}
            <h2
              id="model-video-examples-title"
              className="mt-3 text-balance text-3xl font-black leading-[1] tracking-[-0.04em] sm:text-4xl lg:text-5xl"
            >
              {content.title}
            </h2>
          </div>

          {content.description && (
            <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7 lg:mt-0 lg:text-right">
              {content.description}
            </p>
          )}
        </header>

        <div className="grid grid-cols-2 grid-rows-[repeat(20,minmax(0,5.75rem))] gap-2.5 sm:grid-cols-3 sm:grid-rows-[repeat(14,minmax(0,7rem))] sm:gap-4 xl:grid-cols-4 xl:grid-rows-[repeat(10,minmax(0,9rem))]">
          {items.map((item, index) => (
            <VideoExampleCard
              key={item.id}
              className={layoutClasses[index]}
              title={item.title}
              category={item.category}
              playLabel={content.play_label}
              prompt={item.prompt}
              createLabel={content.create_label}
              videoUrl={item.videoUrl}
              posterUrl={item.posterUrl}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
