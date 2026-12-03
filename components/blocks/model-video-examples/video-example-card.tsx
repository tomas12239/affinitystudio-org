"use client";

import { ArrowRight } from "lucide-react";
import AutoplayVideo from "@/components/ui/autoplay-video";
import { applyExamplePrompt } from "@/lib/example-prompt";

type VideoExampleCardProps = {
  className: string;
  title: string;
  category: string;
  playLabel: string;
  prompt: string;
  createLabel: string;
  videoUrl: string;
  posterUrl: string;
};

export default function VideoExampleCard({
  className,
  title,
  category,
  playLabel,
  prompt,
  createLabel,
  videoUrl,
  posterUrl,
}: VideoExampleCardProps) {
  return (
    <article
      className={`group relative flex h-full flex-col overflow-hidden rounded-[1.1rem] border border-white/10 bg-[#07100c] shadow-[0_20px_60px_rgba(0,0,0,0.3)] transition duration-500 hover:-translate-y-1 hover:border-emerald-300/30 hover:shadow-[0_28px_80px_rgba(0,0,0,0.5)] sm:rounded-[1.4rem] ${className}`}
    >
      <div className="relative min-h-0 w-full flex-1">
        <AutoplayVideo
          className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.025]"
          src={videoUrl}
          poster={posterUrl}
          aria-label={`${playLabel}: ${title}`}
        />

        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/10"
          aria-hidden="true"
        />

        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-3 sm:p-5">
          <span className="inline-flex rounded-full border border-white/15 bg-black/35 px-2 py-1 text-[0.55rem] font-black uppercase tracking-[0.14em] text-emerald-100/80 backdrop-blur-md sm:px-2.5 sm:text-[0.62rem]">
            {category}
          </span>
          <h3 className="mt-2 text-sm font-black leading-tight tracking-[-0.025em] text-white sm:text-lg">
            {title}
          </h3>
        </div>
      </div>

      <button
        type="button"
        onClick={() => applyExamplePrompt({ media: "video", prompt })}
        aria-label={`${createLabel}: ${title}`}
        className="flex h-11 w-full items-center justify-center gap-2 border-t border-white/10 px-3 text-xs font-bold text-slate-400 transition hover:bg-white/[0.035] hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-300 sm:h-12 sm:text-sm"
      >
        <span>{createLabel}</span>
        <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
      </button>
    </article>
  );
}
