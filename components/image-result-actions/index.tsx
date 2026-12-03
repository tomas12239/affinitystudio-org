"use client";

import {
  Check,
  Download,
  Film,
  Loader2,
  RefreshCw,
} from "lucide-react";

import ShareCreation from "@/components/share/share-creation";
import { trackAnalyticsEvent } from "@/lib/analytics";
import { cn } from "@/lib/utils";

export type ImageToVideoHandoff = {
  imageUrl: string;
  prompt?: string;
  aspectRatio?: string;
};

type ImageResultActionsProps = {
  imageUrl: string;
  prompt?: string;
  aspectRatio?: string;
  modelId?: string;
  modelLabel?: string;
  source: string;
  isDownloading?: boolean;
  downloadCompletedSignal?: number;
  onDownload: () => void | Promise<void>;
  onRegenerate: () => void | Promise<void>;
  hideRegenerate?: boolean;
  onImageToVideo: (handoff: ImageToVideoHandoff) => void | Promise<void>;
  layout?: "stacked" | "single-row" | "two-column";
  className?: string;
};

const buttonClass =
  "inline-flex min-h-[66px] h-auto min-w-0 w-full flex-col items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/[0.055] px-1.5 py-2 text-center text-[10px] font-black leading-tight text-white/78 transition hover:border-emerald-300/35 hover:bg-emerald-300/10 hover:text-emerald-100 disabled:cursor-wait disabled:opacity-55 sm:min-h-11 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm";

export default function ImageResultActions({
  imageUrl,
  prompt,
  aspectRatio,
  modelId,
  modelLabel,
  source,
  isDownloading = false,
  downloadCompletedSignal = 0,
  onDownload,
  onRegenerate,
  hideRegenerate = false,
  onImageToVideo,
  layout = "stacked",
  className,
}: ImageResultActionsProps) {
  const singleRow = layout === "single-row";
  const twoColumn = layout === "two-column";

  const handleDownload = () => {
    trackAnalyticsEvent("ImageResultActionClicked", {
      action: "download",
      source,
    });
    void onDownload();
  };

  const handleRegenerate = () => {
    trackAnalyticsEvent("ImageResultActionClicked", {
      action: "regenerate",
      source,
    });
    void onRegenerate();
  };

  const openImageToVideo = () => {
    trackAnalyticsEvent("ImageResultActionClicked", {
      action: "image-to-video",
      source,
    });
    void onImageToVideo({ imageUrl, prompt, aspectRatio });
  };

  const shareButtonClass = cn(
    buttonClass,
    singleRow &&
      "min-h-16 flex-col gap-1 px-2 py-2.5 text-[11px] leading-tight sm:text-xs [&>span]:break-normal",
    twoColumn && "min-h-14 px-2.5 text-xs sm:text-sm",
    "border-emerald-200/70 bg-gradient-to-r from-lime-300 to-emerald-300 text-emerald-950 shadow-[0_10px_28px_rgba(52,211,153,.24)] hover:border-lime-200 hover:text-emerald-950 hover:brightness-105 [&>svg]:size-5 sm:[&>svg]:size-4",
  );

  const actionButtonClass = cn(
    buttonClass,
    singleRow &&
      "min-h-16 flex-col gap-1 px-2 py-2.5 text-[11px] leading-tight sm:text-xs [&>span]:break-normal",
    twoColumn && "min-h-14 px-2.5 text-xs sm:text-sm",
  );
  const primaryButtonClass = cn(
    actionButtonClass,
    singleRow && "col-span-4 lg:col-span-1",
  );
  const toolButtonClass = cn(
    actionButtonClass,
    singleRow && "col-span-12 lg:col-span-1",
    twoColumn && "col-span-2",
  );

  const toolButtons = (
    <button
      type="button"
      onClick={openImageToVideo}
      className={toolButtonClass}
    >
      <Film className="size-5 shrink-0 sm:size-4" aria-hidden="true" />
      <span className="min-w-0 whitespace-nowrap sm:hidden">Video</span>
      <span className="hidden min-w-0 break-words sm:inline">Image to Video</span>
    </button>
  );

  return (
    <div
      className={cn(
        "w-full",
        !singleRow && !twoColumn &&
          "grid grid-cols-4 gap-2 sm:block sm:space-y-2.5",
        className,
      )}
    >
      <div
        className={cn(
          singleRow
            ? "grid grid-cols-12 gap-2 pb-1 lg:grid-cols-7"
            : twoColumn
              ? "grid grid-cols-2 gap-2"
              : "contents sm:grid sm:grid-cols-3 sm:gap-2",
        )}
      >
        <button
          type="button"
          onClick={handleDownload}
          disabled={isDownloading}
          className={cn(
            primaryButtonClass,
            "border-emerald-300/30 bg-emerald-300/[0.13] text-emerald-100 hover:bg-emerald-300/20",
          )}
        >
          {isDownloading ? (
            <Loader2 className="size-5 shrink-0 animate-spin sm:size-4" aria-hidden="true" />
          ) : downloadCompletedSignal ? (
            <Check className="size-5 shrink-0 sm:size-4" aria-hidden="true" />
          ) : (
            <Download className="size-5 shrink-0 sm:size-4" aria-hidden="true" />
          )}
          <span className="min-w-0 whitespace-nowrap">
            {downloadCompletedSignal ? "Downloaded" : "Download"}
          </span>
        </button>

        {!hideRegenerate && <button type="button" onClick={handleRegenerate} className={primaryButtonClass}>
          <RefreshCw className="size-5 shrink-0 sm:size-4" aria-hidden="true" />
          <span className="min-w-0 whitespace-nowrap">Regenerate</span>
        </button>}

        <div
          className={cn(
            "min-w-0 [&>div]:h-full [&>div]:w-full [&_button]:h-full [&_button]:w-full",
            singleRow && "col-span-4 lg:col-span-1",
          )}
        >
          <ShareCreation
            mediaType="image"
            mediaUrl={imageUrl}
            modelId={modelId}
            modelLabel={modelLabel}
            aspectRatio={aspectRatio}
            source={source}
            downloadCompletedSignal={downloadCompletedSignal}
            buttonClassName={shareButtonClass}
          />
        </div>

        {singleRow || twoColumn ? toolButtons : null}
      </div>

      {!singleRow && !twoColumn ? (
        <div className="contents sm:grid sm:grid-cols-1 sm:gap-2">
          {toolButtons}
        </div>
      ) : null}

    </div>
  );
}
