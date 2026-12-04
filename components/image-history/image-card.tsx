"use client";

import { ImageGeneration } from "@/types/image-generation";
import moment from "moment";
import downloadPhoto from "@/utils/downloadPhoto";
import { toast } from "sonner";
import { useState } from "react";
import { Image as ImageIcon, Sparkles } from "lucide-react";
import ImageResultActions, {
  type ImageToVideoHandoff,
} from "@/components/image-result-actions";
import { useRouter } from "@/i18n/routing";
import { saveImageToolHandoff } from "@/lib/image-tool-handoff";

interface ImageCardProps {
  generation: ImageGeneration;
  onImageToVideo: (handoff: ImageToVideoHandoff) => void;
}

export default function ImageCard({
  generation,
  onImageToVideo,
}: ImageCardProps) {
  const router = useRouter();
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadCompletedSignal, setDownloadCompletedSignal] = useState(0);
  const imageUrl = generation.generated_image_url || generation.r2_url || "";
  const prompt =
    generation.request_params?.prompt ||
    generation.elements ||
    generation.theme ||
    "";
  const aspectRatio = generation.request_params?.aspectRatio;
  const requestedModel =
    generation.request_params?.requestedModel || generation.model;
  const generationMode =
    generation.request_params?.mode === "edit" ? "edit" : "t2i";
  const editReferenceUrl =
    generation.original_image_url ||
    generation.request_params?.publicImageUrls?.[0];

  const handleDownload = async () => {
    if (!imageUrl || isDownloading) return;

    setIsDownloading(true);
    try {
      await downloadPhoto(
        imageUrl,
        `affinitystudio-${generation.theme}-${generation.uuid}.png`,
      );
      setDownloadCompletedSignal(Date.now());
      toast.success(<span>Image downloaded successfully!</span>);
    } catch (error) {
      console.error("Error downloading image:", error);
      toast.error(<span>Failed to download image</span>);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleRegenerate = () => {
    const sourceImageUrl = editReferenceUrl || imageUrl;
    const toolType = generation.tool_type || generation.request_params?.tool;

    if (toolType === "upscayl" && sourceImageUrl) {
      saveImageToolHandoff("upscale", { imageUrl: sourceImageUrl });
      router.push("/ai-photo-upscaler");
      return;
    }
    if (toolType === "background_remover" && sourceImageUrl) {
      saveImageToolHandoff("remove-background", { imageUrl: sourceImageUrl });
      router.push("/ai-background-remover");
      return;
    }
    if (toolType === "watermark_remover" && sourceImageUrl) {
      saveImageToolHandoff("remove-watermark", { imageUrl: sourceImageUrl });
      router.push("/ai-object-remover");
      return;
    }

    const handoffImageUrl =
      generationMode === "edit" && editReferenceUrl
        ? editReferenceUrl
        : imageUrl;

    if (!handoffImageUrl) return;
    saveImageToolHandoff("regenerate-image", {
      imageUrl: handoffImageUrl,
      prompt,
      aspectRatio,
      generationMode,
    });

    router.push({
      pathname: "/create",
      query: {
        media: "image",
        ...(requestedModel ? { model: requestedModel } : {}),
        ...(aspectRatio ? { ratio: aspectRatio } : {}),
      },
    });
  };

  return (
    <article className="group grid overflow-hidden rounded-[24px] border border-emerald-300/15 bg-[linear-gradient(135deg,#06120d_0%,#0b1711_58%,#07100c_100%)] text-white shadow-[0_18px_55px_rgba(0,0,0,.24)] transition duration-300 hover:-translate-y-0.5 hover:border-emerald-300/30 hover:shadow-[0_24px_70px_rgba(0,0,0,.34)] lg:grid-cols-[168px_minmax(0,1fr)]">
      <div className="p-3 lg:pr-0">
        <div className="relative aspect-[4/3] h-full min-h-[184px] overflow-hidden rounded-[18px] border border-white/10 bg-black/50 lg:aspect-auto">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={`${generation.theme} AffinityStudio image`}
              className="h-full w-full object-contain transition duration-500 group-hover:scale-[1.02]"
              loading="lazy"
            />
          ) : (
            <div className="grid h-full place-items-center text-emerald-100/25">
              <ImageIcon className="size-10" aria-hidden="true" />
            </div>
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/55 to-transparent" />
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/45 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-white/75 backdrop-blur-md">
            <ImageIcon className="size-3" aria-hidden="true" />
            <span>Image</span>
          </span>
        </div>
      </div>

      <div className="flex min-w-0 flex-col p-4 pt-2 sm:p-5 lg:p-4 lg:pl-5">
        <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-white/45">
          <span translate="no">
            {moment(generation.created_at).format("MM/DD/YYYY, hh:mm A")}
          </span>
          <span
            className={`ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.12em] ${
              generation.status === "completed"
                ? "bg-emerald-300/10 text-emerald-200"
                : generation.status === "pending"
                  ? "bg-amber-300/10 text-amber-200"
                  : "bg-red-300/10 text-red-200"
            }`}
          >
            <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
            <span>{generation.status}</span>
          </span>
        </div>

        <h3 className="line-clamp-1 text-lg font-black capitalize tracking-[-0.02em] sm:text-xl">
          <span>{generation.theme}</span>
        </h3>
        {prompt ? (
          <p className="mt-2 line-clamp-2 max-w-3xl text-sm leading-6 text-slate-400">
            <span>{prompt}</span>
          </p>
        ) : null}

        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-bold text-emerald-100/65">
          <span className="rounded-full bg-white/[0.055] px-2.5 py-1">
            <span>{generation.presentation?.modeLabel ?? (generationMode === "edit" ? "Edit" : "Text to Image")}</span>
          </span>
          {aspectRatio ? (
            <span className="rounded-full bg-white/[0.055] px-2.5 py-1" translate="no">
              {aspectRatio}
            </span>
          ) : null}
          <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.055] px-2.5 py-1">
            <Sparkles className="size-3" aria-hidden="true" />
            <span translate="no">{generation.credits_used}</span>
            <span> credits</span>
          </span>
        </div>

        {generation.status === "completed" && imageUrl ? (
          <ImageResultActions
            imageUrl={imageUrl}
            prompt={prompt}
            aspectRatio={aspectRatio}
            modelId={requestedModel}
            modelLabel={generation.presentation?.modelLabel ?? requestedModel}
            source="my_images_history"
            isDownloading={isDownloading}
            downloadCompletedSignal={downloadCompletedSignal}
            onDownload={handleDownload}
            onRegenerate={handleRegenerate}
            hideRegenerate={generation.presentation?.hideRegenerate}
            onImageToVideo={onImageToVideo}
            layout="single-row"
            className="mt-auto pt-4"
          />
        ) : null}
      </div>
    </article>
  );
}
