"use client";

import { useState } from "react";
import { Film, X } from "lucide-react";

import UploadSection from "@/components/blocks/upload-section";
import type { ImageToVideoHandoff } from "@/components/image-result-actions";
import type { ImageGeneration } from "@/types/image-generation";
import ImageCard from "./image-card";

type VideoPreset = ImageToVideoHandoff & { requestId: number };

export default function ImageHistoryWorkspace({
  generations,
}: {
  generations: ImageGeneration[];
}) {
  const [videoPreset, setVideoPreset] = useState<VideoPreset | null>(null);

  const openImageToVideo = (handoff: ImageToVideoHandoff) => {
    setVideoPreset({ ...handoff, requestId: Date.now() });
    window.requestAnimationFrame(() => {
      document
        .getElementById("my-images-video-workspace")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  return (
    <>
      {videoPreset ? (
        <section
          id="my-images-video-workspace"
          className="mb-6 rounded-[24px] border border-emerald-300/15 bg-[#07100b] p-3 shadow-[0_24px_80px_rgba(0,0,0,.3)] sm:p-4"
        >
          <div className="mb-3 flex items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2 text-base font-black text-emerald-200">
              <Film className="size-5" aria-hidden="true" />
              <span>AI Video</span>
            </div>
            <button
              type="button"
              onClick={() => setVideoPreset(null)}
              className="grid size-11 place-items-center rounded-xl border border-white/10 bg-white/[0.055] text-white/60 transition hover:border-emerald-300/30 hover:text-white"
              aria-label="Close AI Video workspace"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
          <UploadSection
            key={videoPreset.requestId}
            embedded
            hideMediaTabs
            redirectToCreateOnStart={false}
            initialMedia="video"
            initialReferenceUrl={videoPreset.imageUrl}
            initialPrompt={videoPreset.prompt || ""}
            initialAspectRatio={videoPreset.aspectRatio || "9:16"}
            initialVideoMode="image_to_video"
          />
        </section>
      ) : null}

      <div className="space-y-4">
        {generations.map((generation) => (
          <ImageCard
            key={generation.uuid}
            generation={generation}
            onImageToVideo={openImageToVideo}
          />
        ))}
      </div>
    </>
  );
}
