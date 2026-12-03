"use client";

import { ArrowRight } from "lucide-react";

import AutoplayVideo from "@/components/ui/autoplay-video";
import { applyExamplePrompt } from "@/lib/example-prompt";
import type { ShowcaseVideo } from "@/lib/showcase-video-library";

export default function VideoShowcaseCard({
  video,
}: {
  video: ShowcaseVideo;
}) {
  return (
    <article className="group relative mb-3 break-inside-avoid overflow-hidden rounded-2xl border border-white/10 bg-[#0b0f0d] shadow-[0_18px_55px_rgba(0,0,0,0.32)] transition duration-500 hover:-translate-y-1 hover:border-emerald-300/25 hover:shadow-[0_26px_80px_rgba(0,0,0,0.48)] focus-within:ring-2 focus-within:ring-emerald-300 sm:mb-4">
      <div className="relative w-full" style={{ aspectRatio: video.aspectRatio }}>
        <AutoplayVideo
          className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.025]"
          src={video.videoUrl}
          poster={video.posterUrl}
          aria-label={`${video.title} - ${video.category}`}
        />
      </div>

      <button
        type="button"
        onClick={() =>
          applyExamplePrompt({ media: "video", prompt: video.prompt })
        }
        aria-label={`Try prompt for ${video.title}`}
        className="group/action flex w-full items-center justify-between border-t border-white/10 bg-[#101713] px-4 py-3 text-left text-sm font-black text-[#baff58] transition hover:bg-[#baff58] hover:text-[#071008] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-300"
      >
        <span>Try this prompt</span>
        <span className="grid size-7 place-items-center rounded-full border border-current/25 bg-current/10 transition group-hover/action:translate-x-0.5">
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </span>
      </button>
    </article>
  );
}
