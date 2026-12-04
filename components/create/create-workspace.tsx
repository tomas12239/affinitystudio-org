"use client";
import { ResultVideo } from "@/components/generation/result-video";
import { RetryImage } from "@/components/ui/retry-image";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Clock3,
  Download,
  Film,
  ImageIcon,
  LoaderCircle,
  RefreshCw,
  Search,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { Link } from "@/i18n/routing";
import UploadSection from "@/components/blocks/upload-section";
import ImageResultActions from "@/components/image-result-actions";
import ShareCreation from "@/components/share/share-creation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAppContext } from "@/contexts/app";
import type { ImageGeneration } from "@/types/image-generation";
import type { VideoTask } from "@/types/video-task";
import { isSelectedImageModel, selectedImageEndpoints } from "@/lib/selected-image/catalog";
import type { ImageModelDisplayId } from "@/components/blocks/upload-section";
import downloadPhoto from "@/utils/downloadPhoto";
import { downloadVideo } from "@/utils/downloadVideo";
import { consumeImageToolHandoff } from "@/lib/image-tool-handoff";
import { getCreateCopy } from "./create-copy";

type MediaKind = "image" | "video";
type MediaFilter = "all" | MediaKind;
type GeneratorPreset = {
  id: number;
  media: MediaKind;
  prompt: string;
  referenceUrl?: string;
  aspectRatio?: string;
  videoMode?: "text_to_video" | "image_to_video";
  imageModel?: ImageModelDisplayId;
  videoModelId?: string;
};

type CreationItem = {
  id: string;
  kind: "image" | "video";
  status: string;
  prompt: string;
  createdAt: string;
  updatedAt: string;
  mediaUrl?: string;
  previewUrl?: string;
  downloadUrl?: string;
  aspectRatio?: string;
  detail?: string;
  modelId?: string;
  modelLabel?: string;
  hideRegenerate?: boolean;
  statusEndpoint?: string;
  credits?: number;
  generationMode?: string;
  referenceUrl?: string;
  error?: string | null;
};

function isPending(status: string) {
  return status === "pending" || status === "processing";
}

function normalizeMediaFilter(value: string | null): MediaFilter {
  const normalized = value?.replace(/\/+$/, "");
  return normalized === "image" || normalized === "video" || normalized === "all"
    ? normalized
    : "all";
}

function getPreviewFrameClass(item: CreationItem) {
  const ratio = item.aspectRatio?.replace(/\s/g, "");

  if (ratio === "9:16") return "mx-auto aspect-[9/16] w-full max-w-[350px]";
  if (ratio === "3:4") return "mx-auto aspect-[3/4] w-full max-w-[440px]";
  if (ratio === "4:5") return "mx-auto aspect-[4/5] w-full max-w-[470px]";
  if (ratio === "1:1") return "mx-auto aspect-square w-full max-w-[680px]";
  if (ratio === "4:3") return "aspect-[4/3] w-full";
  if (ratio === "3:2") return "aspect-[3/2] w-full";
  if (ratio === "16:9") return "aspect-video w-full";

  return item.kind === "video"
    ? "aspect-video w-full"
    : "mx-auto aspect-square w-full max-w-[680px] xl:aspect-video xl:max-w-none";
}

function normalizeCreations(
  images: ImageGeneration[],
  videos: VideoTask[],
): CreationItem[] {
  return [
    ...images.map((item): CreationItem => ({
      id: item.uuid,
      kind: "image",
      status: item.status,
      prompt: item.request_params?.prompt || item.elements || item.theme || "",
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      mediaUrl: item.generated_image_url || item.r2_url || undefined,
      aspectRatio: item.request_params?.aspectRatio,
      detail: item.request_params?.imageSize,
      modelId: item.request_params?.requestedModel || item.model,
      modelLabel: item.presentation?.modelLabel ?? item.request_params?.requestedModel ?? item.model,
      hideRegenerate: item.presentation?.hideRegenerate,
      statusEndpoint: item.presentation?.statusEndpoint,
      credits: item.credits_used,
      generationMode: item.request_params?.mode,
      referenceUrl: item.original_image_url,
      error: item.error_message,
    })),
    ...videos.map((item): CreationItem => ({
      id: item.id,
      kind: "video",
      status: item.status,
      prompt: item.prompt || "",
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      mediaUrl: item.generated_video_url || item.output_video_url || undefined,
      // Provider URLs are the most reliable source for inline playback on
      // mobile Safari. Keep the stored R2 URL separate for downloads and as
      // the first preview fallback.
      previewUrl: item.output_video_url || item.generated_video_url || undefined,
      downloadUrl: item.generated_video_url || item.output_video_url || undefined,
      aspectRatio: item.aspect_ratio,
      detail: [item.resolution, item.duration].filter(Boolean).join(" · "),
      modelId: item.requested_model_id || item.model_type,
      modelLabel: item.requested_model_id || item.model_type,
      credits: item.credits_used,
      generationMode: item.generation_type,
      referenceUrl: item.input_image_url,
      error: item.error_message,
    })),
  ].sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

function CreationLoading({
  item,
  label,
  body,
}: {
  item: CreationItem;
  label: string;
  body: string;
}) {
  return (
    <div className="relative flex h-full min-h-[280px] flex-col overflow-hidden rounded-[22px] bg-[#101713] p-5">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(52,211,153,.2),transparent_36%),radial-gradient(circle_at_90%_90%,rgba(34,211,238,.12),transparent_38%)]" />
      <div className="absolute inset-0 opacity-30 [background-image:linear-gradient(110deg,transparent_35%,rgba(255,255,255,.12)_48%,transparent_61%)] [background-size:250%_100%] animate-[shimmer_2.4s_infinite]" />
      <div className="relative flex items-center justify-between">
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-[11px] font-black uppercase tracking-[0.12em] text-emerald-200">
          <span className="size-1.5 animate-pulse rounded-full bg-emerald-300" />
          {label}
        </span>
        {item.kind === "image" ? (
          <ImageIcon className="size-4 text-emerald-100/35" />
        ) : (
          <Film className="size-4 text-emerald-100/35" />
        )}
      </div>
      <div className="relative my-auto flex flex-col items-center py-8 text-center">
        <span className="relative grid size-20 place-items-center">
          <span className="absolute inset-0 animate-ping rounded-full border border-emerald-300/15" />
          <span className="grid size-14 place-items-center rounded-2xl border border-white/10 bg-black/30 shadow-[0_14px_40px_rgba(0,0,0,.35)] backdrop-blur">
            <LoaderCircle className="size-6 animate-spin text-emerald-300" />
          </span>
        </span>
        <p className="mt-4 text-sm font-black text-white">{body}</p>
        <div className="mt-4 h-1.5 w-36 overflow-hidden rounded-full bg-white/8">
          <span className="block h-full w-1/2 animate-[progress_1.8s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-emerald-400 to-cyan-300" />
        </div>
      </div>
      <p className="relative line-clamp-2 text-sm font-semibold leading-6 text-emerald-50/65">
        {item.prompt}
      </p>
    </div>
  );
}

function CreationPreview({
  item,
  openLabel,
  onOpen,
}: {
  item: CreationItem;
  openLabel: string;
  onOpen?: () => void;
}) {
  const directPreviewUrl = item.previewUrl || item.mediaUrl;
  const storedVideoUrl = item.downloadUrl || item.mediaUrl;
  if (!item.mediaUrl) {
    return (
      <div className="grid h-full min-h-[280px] place-items-center bg-[radial-gradient(circle_at_center,rgba(244,63,94,.12),transparent_52%),#101313] p-8 text-center">
        <span>
          <AlertTriangle className="mx-auto size-7 text-rose-300" />
          <span className="mt-3 block text-sm font-bold text-rose-100/80">
            {item.error || item.status}
          </span>
        </span>
      </div>
    );
  }

  return (
    <div className="group/preview relative h-full min-h-[280px] overflow-hidden bg-[#0d120f]">
      {item.kind === "image" ? (
        <button
          type="button"
          onClick={onOpen}
          className="block h-full min-h-[280px] w-full cursor-zoom-in"
          aria-label={openLabel}
        >
          <RetryImage manualRetry={false}
            src={item.mediaUrl}
            alt={item.prompt}
            className="h-full min-h-[280px] w-full object-contain transition duration-700 group-hover/preview:scale-[1.015]"
            loading="lazy"
          />
        </button>
      ) : (
        <ResultVideo preview={directPreviewUrl || item.mediaUrl} stored={storedVideoUrl || item.mediaUrl} className="h-full min-h-[280px] w-full object-contain" />
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/70 to-transparent" />
      <button
        type="button"
        onClick={
          item.kind === "image"
            ? onOpen
            : () =>
                window.open(
                  directPreviewUrl,
                  "_blank",
                  "noopener,noreferrer",
                )
        }
        className="absolute bottom-3 right-3 inline-flex size-10 items-center justify-center rounded-full border border-white/15 bg-black/55 text-white shadow-lg backdrop-blur transition hover:scale-105 hover:bg-emerald-400 hover:text-emerald-950"
        aria-label={openLabel}
      >
        <ArrowUpRight className="size-4" />
      </button>
    </div>
  );
}

function CreationActions({
  item,
  copy,
  onUsePreset,
  layout = "single-row",
}: {
  item: CreationItem;
  copy: ReturnType<typeof getCreateCopy>;
  onUsePreset: (preset: Omit<GeneratorPreset, "id">) => void;
  layout?: "single-row" | "grid";
}) {
  const videoT = useTranslations("video_generator");
  const uploadT = useTranslations("upload");
  const { user, setShowPricingModal } = useAppContext();
  const [downloading, setDownloading] = useState(false);
  const [downloadCompletedSignal, setDownloadCompletedSignal] = useState(0);
  const downloadUrl =
    item.kind === "video"
      ? item.downloadUrl || item.previewUrl || item.mediaUrl
      : item.mediaUrl;

  useEffect(() => {
    setDownloadCompletedSignal(0);
  }, [item.id]);

  if (item.status !== "completed" || !downloadUrl) return null;

  const handleDownload = async () => {
    if (!downloadUrl || downloading) return;

    if (item.kind === "video" && !user?.credits?.is_recharged) {
      toast.info(<span>{videoT("upgrade_download")}</span>);
      setShowPricingModal(true);
      return;
    }

    setDownloading(true);
    const toastId =
      item.kind === "video"
        ? toast.loading(<span>{videoT("download")}</span>)
        : undefined;

    try {
      if (item.kind === "image") {
        if (!user?.credits?.is_recharged) {
          await new Promise((resolve) => window.setTimeout(resolve, 10_000));
        }
        await downloadPhoto(
          downloadUrl,
          `affinitystudio-image-${item.id}.png`,
        );
        toast.success(<span>{uploadT("download_success")}</span>);
      } else {
        await downloadVideo(
          downloadUrl,
          `affinitystudio-video-${item.id}.mp4`,
        );
        toast.success(<span>{uploadT("download_success")}</span>, {
          id: toastId,
        });
      }
      setDownloadCompletedSignal(Date.now());
    } catch {
      toast.error(<span>{uploadT("download_failed")}</span>, {
        id: toastId,
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleRegenerate = () => {
    if (item.kind === "image") {
      onUsePreset({
        media: "image",
        prompt: item.prompt,
        aspectRatio: item.aspectRatio,
        referenceUrl:
          item.generationMode === "edit" ? item.referenceUrl : undefined,
      });
      return;
    }

    const videoMode =
      item.generationMode === "image_to_video" ||
      item.generationMode === "reference_to_video"
        ? "image_to_video"
        : "text_to_video";
    onUsePreset({
      media: "video",
      prompt: item.prompt,
      aspectRatio: item.aspectRatio,
      videoMode,
      referenceUrl:
        videoMode === "image_to_video" ? item.referenceUrl : undefined,
    });
  };

  const buttonClass =
    layout === "grid"
      ? "inline-flex h-11 min-w-0 items-center justify-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.055] px-2.5 text-center text-xs font-black leading-tight text-white/78 transition hover:border-emerald-300/30 hover:bg-emerald-300/10 hover:text-emerald-100"
      : "inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/[0.09] bg-white/[0.055] px-3.5 text-xs font-black text-white/78 transition hover:border-emerald-300/30 hover:bg-emerald-300/10 hover:text-emerald-100";

  if (item.kind === "image") {
    return (
      <ImageResultActions
        imageUrl={downloadUrl}
        prompt={item.prompt}
        aspectRatio={item.aspectRatio}
        modelId={item.modelId}
        modelLabel={item.modelLabel}
        source="creation_history"
        isDownloading={downloading}
        downloadCompletedSignal={downloadCompletedSignal}
        onDownload={handleDownload}
        onRegenerate={handleRegenerate}
        hideRegenerate={item.hideRegenerate}
        onImageToVideo={(handoff) =>
          onUsePreset({
            media: "video",
            prompt: handoff.prompt || "",
            aspectRatio: handoff.aspectRatio,
            referenceUrl: handoff.imageUrl,
            videoMode: "image_to_video",
          })
        }
        layout={layout === "grid" ? "two-column" : "single-row"}
      />
    );
  }

  return (
    <div
      className={
        layout === "grid"
          ? "grid grid-cols-2 gap-2"
          : "flex flex-nowrap gap-2 overflow-x-auto pb-1"
      }
    >
      <button
        type="button"
        onClick={handleDownload}
        disabled={downloading}
        className={`${buttonClass} disabled:cursor-wait disabled:opacity-55`}
      >
        {downloading ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : downloadCompletedSignal ? (
          <Check className="size-4" />
        ) : (
          <Download className="size-4" />
        )}
        <span>
          {downloadCompletedSignal
            ? "Downloaded"
            : !user?.credits?.is_recharged
              ? videoT("upgrade_download")
              : copy.download}
        </span>
      </button>

      <ShareCreation
        mediaType={item.kind}
        mediaUrl={downloadUrl}
        previewUrl={item.previewUrl || item.mediaUrl}
        modelId={item.modelId}
        modelLabel={item.modelLabel}
        aspectRatio={item.aspectRatio}
        source="creation_history"
        downloadCompletedSignal={downloadCompletedSignal}
        buttonClassName={buttonClass}
      />

      <button
        type="button"
        onClick={handleRegenerate}
        className={`${buttonClass} border-emerald-300/20 bg-emerald-300/[0.09] text-emerald-100 hover:border-emerald-300/40 hover:bg-emerald-300/15`}
      >
        <RefreshCw className="size-4" />
        <span>{copy.regenerate}</span>
      </button>
    </div>
  );
}

function CreationCard({
  item,
  locale,
  copy,
  highlighted,
  onUsePreset,
  onOpen,
}: {
  item: CreationItem;
  locale: string;
  copy: ReturnType<typeof getCreateCopy>;
  highlighted: boolean;
  onUsePreset: (preset: Omit<GeneratorPreset, "id">) => void;
  onOpen: () => void;
}) {
  const statusLabel =
    item.status === "pending"
      ? copy.queued
      : item.status === "processing"
        ? copy.generating
        : item.status === "completed"
          ? copy.completed
          : copy.failed;

  return (
    <article
      id={`creation-${item.id}`}
      className={`group w-full max-w-[620px] scroll-mt-32 rounded-[24px] border bg-white/[0.025] p-3 shadow-[0_24px_70px_rgba(0,0,0,.18)] transition duration-300 sm:p-4 xl:max-w-[1180px] ${
        highlighted
          ? "border-emerald-300/55 ring-4 ring-emerald-300/10"
          : "border-white/[0.07] hover:border-emerald-300/25"
      }`}
    >
      <div className="mb-4 px-1 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-black uppercase tracking-[0.1em] ${
              item.kind === "image"
                ? "border-cyan-300/15 bg-cyan-300/[0.08] text-cyan-100"
                : "border-emerald-300/15 bg-emerald-300/[0.08] text-emerald-100"
            }`}
          >
            {item.kind === "image" ? (
              <ImageIcon className="size-3" />
            ) : (
              <Film className="size-3" />
            )}
            {item.kind === "image" ? copy.images : copy.videos}
          </span>
          <time
            dateTime={item.createdAt}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-white/38"
          >
            <Clock3 className="size-3.5" />
            {new Intl.DateTimeFormat(locale, {
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
              hour: "2-digit",
              minute: "2-digit",
            }).format(new Date(item.createdAt))}
          </time>
          <span
            className={`ml-auto inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.1em] ${
              item.status === "completed"
                ? "text-emerald-200/65"
                : item.status === "failed"
                  ? "text-rose-200"
                  : "text-cyan-200"
            }`}
          >
            <span className="size-1.5 rounded-full bg-current" />
            {statusLabel}
          </span>
        </div>

        <p className="mt-3 text-[15px] font-bold leading-6 text-white/88">
          {item.prompt || copy.noPrompt}
        </p>

        {(item.aspectRatio ||
          item.detail ||
          typeof item.credits === "number") && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-emerald-50/42">
            {item.aspectRatio && (
              <span className="rounded-md bg-white/[0.045] px-2 py-1">
                {item.aspectRatio}
              </span>
            )}
            {item.detail && (
              <span className="rounded-md bg-white/[0.045] px-2 py-1">
                {item.detail}
              </span>
            )}
            {typeof item.credits === "number" && (
              <span className="rounded-md bg-white/[0.045] px-2 py-1">
                {item.credits} {copy.credits}
              </span>
            )}
          </div>
        )}
      </div>

      <div
        className={`${getPreviewFrameClass(item)} min-h-[280px] overflow-hidden rounded-[18px] border border-white/[0.07]`}
      >
        {isPending(item.status) ? (
          <CreationLoading
            item={item}
            label={statusLabel}
            body={copy.processingTitle}
          />
        ) : (
          <CreationPreview
            item={item}
            openLabel={copy.open}
            onOpen={item.kind === "image" ? onOpen : undefined}
          />
        )}
      </div>

      <div className="mt-3">
        <CreationActions
          item={item}
          copy={copy}
          onUsePreset={onUsePreset}
        />
      </div>
    </article>
  );
}

function CreationDetailsDialog({
  item,
  locale,
  copy,
  onClose,
  onUsePreset,
}: {
  item: CreationItem | null;
  locale: string;
  copy: ReturnType<typeof getCreateCopy>;
  onClose: () => void;
  onUsePreset: (preset: Omit<GeneratorPreset, "id">) => void;
}) {
  if (!item || item.kind !== "image" || !item.mediaUrl) return null;

  const statusLabel =
    item.status === "pending"
      ? copy.queued
      : item.status === "processing"
        ? copy.generating
        : item.status === "completed"
          ? copy.completed
          : copy.failed;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        overlayClassName="bg-black/90 backdrop-blur-md"
        className="flex h-[94svh] w-[96vw] max-w-[1680px] gap-0 overflow-hidden border-white/10 bg-[#080c0a] p-0 text-white shadow-[0_40px_140px_rgba(0,0,0,.75)] sm:rounded-[26px] [&>button]:right-4 [&>button]:top-4 [&>button]:z-20 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center [&>button]:rounded-full [&>button]:border [&>button]:border-white/10 [&>button]:bg-black/45 [&>button]:text-white"
      >
        <DialogTitle className="sr-only">
          {item.prompt || copy.noPrompt}
        </DialogTitle>
        <DialogDescription className="sr-only">{copy.open}</DialogDescription>

        <div className="grid h-full w-full min-h-0 grid-rows-[minmax(50vh,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_390px] lg:grid-rows-1">
          <div className="flex min-h-0 items-center justify-center bg-[radial-gradient(circle_at_center,rgba(52,211,153,.08),transparent_48%),#030504] p-3 sm:p-5">
            <RetryImage
              src={item.mediaUrl}
              alt={item.prompt || copy.noPrompt}
              className="max-h-full max-w-full rounded-xl object-contain shadow-[0_24px_90px_rgba(0,0,0,.48)]"
            />
          </div>

          <aside className="flex max-h-[44svh] min-h-0 flex-col overflow-y-auto border-t border-white/[0.08] bg-[#0c1510] p-5 lg:max-h-none lg:border-l lg:border-t-0 lg:p-7">
            <div className="flex flex-wrap items-center gap-2 pr-12">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300/15 bg-cyan-300/[0.08] px-2.5 py-1.5 text-[10px] font-black uppercase tracking-[0.1em] text-cyan-100">
                <ImageIcon className="size-3" />
                {copy.images}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.1em] ${
                  item.status === "completed"
                    ? "text-emerald-200/65"
                    : item.status === "failed"
                      ? "text-rose-200"
                      : "text-cyan-200"
                }`}
              >
                <span className="size-1.5 rounded-full bg-current" />
                {statusLabel}
              </span>
            </div>

            <p className="mt-5 text-base font-bold leading-7 text-white/90">
              {item.prompt || copy.noPrompt}
            </p>

            {(item.aspectRatio ||
              item.detail ||
              typeof item.credits === "number") && (
              <div className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold text-white/52">
                {item.aspectRatio && (
                  <span className="rounded-lg border border-white/[0.07] bg-white/[0.045] px-2.5 py-1.5">
                    {item.aspectRatio}
                  </span>
                )}
                {item.detail && (
                  <span className="rounded-lg border border-white/[0.07] bg-white/[0.045] px-2.5 py-1.5">
                    {item.detail}
                  </span>
                )}
                {typeof item.credits === "number" && (
                  <span className="rounded-lg border border-white/[0.07] bg-white/[0.045] px-2.5 py-1.5">
                    {item.credits} {copy.credits}
                  </span>
                )}
              </div>
            )}

            <time
              dateTime={item.createdAt}
              className="mt-5 inline-flex items-center gap-2 text-xs font-semibold text-white/36"
            >
              <Clock3 className="size-4" />
              {new Intl.DateTimeFormat(locale, {
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              }).format(new Date(item.createdAt))}
            </time>

            <div className="mt-auto border-t border-white/[0.07] pt-5 lg:mt-8">
              <CreationActions
                item={item}
                copy={copy}
                layout="grid"
                onUsePreset={(preset) => {
                  onClose();
                  onUsePreset(preset);
                }}
              />
            </div>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function CreateWorkspace({
  locale,
  images,
  videos,
}: {
  locale: string;
  images: ImageGeneration[];
  videos: VideoTask[];
}) {
  const copy = getCreateCopy(locale);
  const router = useRouter();
  const searchParams = useSearchParams();
  const highlightedTask = searchParams.get("task");
  const requestedMedia = normalizeMediaFilter(searchParams.get("media"));
  const requestedModel = searchParams.get("model") || undefined;
  const requestedRatio = searchParams.get("ratio") || undefined;
  const sharedCreationId = searchParams.get("share");
  const requestedImageModel = (
    ["nano-banana-2", "nano-banana-pro", "nano-banana", "gpt-image-2", "qwen-image", "seedream-5-flash"] as const
  ).find((model) => model === requestedModel);
  const [mediaFilter, setMediaFilter] = useState<MediaFilter>(
    requestedMedia,
  );
  const [generatorPreset, setGeneratorPreset] = useState<GeneratorPreset>({
    id: sharedCreationId ? 1 : 0,
    media:
      requestedMedia === "image" || requestedMedia === "video"
        ? requestedMedia
        : "video",
    prompt: "",
    aspectRatio: requestedRatio,
    videoMode: "text_to_video",
    imageModel: requestedImageModel,
    videoModelId:
      requestedMedia === "video" ? requestedModel : undefined,
  });

  useEffect(() => {
    const imageHandoff = consumeImageToolHandoff("regenerate-image");
    if (!imageHandoff) return;

    setMediaFilter("image");
    setGeneratorPreset({
      id: Date.now(),
      media: "image",
      prompt: imageHandoff.prompt || "",
      referenceUrl:
        imageHandoff.generationMode === "edit"
          ? imageHandoff.imageUrl
          : undefined,
      aspectRatio: imageHandoff.aspectRatio,
      videoMode: "text_to_video",
      imageModel: requestedImageModel,
    });
  }, [requestedImageModel, requestedMedia, requestedModel]);
  const [selectedCreation, setSelectedCreation] =
    useState<CreationItem | null>(null);
  const [query, setQuery] = useState("");
  const missingTaskRefreshStartedAt = useRef(Date.now());
  const creations = useMemo(
    () => normalizeCreations(images, videos),
    [images, videos],
  );
  const hasPending = creations.some((item) => isPending(item.status));
  const highlightedExists = highlightedTask
    ? creations.some((item) => item.id === highlightedTask)
    : true;

  useEffect(() => {
    if (!hasPending && highlightedExists) return;
    if (highlightedExists) {
      missingTaskRefreshStartedAt.current = Date.now();
    }
    const refreshPendingTasks = async () => {
      if (
        !highlightedExists &&
        Date.now() - missingTaskRefreshStartedAt.current > 120_000
      ) {
        window.clearInterval(interval);
        return;
      }
      const pendingItems = creations.filter((item) => isPending(item.status));
      await Promise.allSettled(
        pendingItems.map((item) =>
          fetch(
            item.kind === "image"
              ? `${item.statusEndpoint ?? (isSelectedImageModel(item.modelId) ? selectedImageEndpoints(item.modelId).status : "/api/image-generation-status")}?generation_id=${encodeURIComponent(item.id)}`
              : `/api/generate-video?taskId=${encodeURIComponent(item.id)}`,
            { cache: "no-store" },
          ),
        ),
      );
      router.refresh();
    };
    const interval = window.setInterval(refreshPendingTasks, 4000);
    return () => window.clearInterval(interval);
  }, [creations, hasPending, highlightedExists, router]);

  useEffect(() => {
    if (!highlightedTask || !highlightedExists) return;
    const highlightedCreation = creations.find(
      (item) => item.id === highlightedTask,
    );
    if (
      highlightedCreation &&
      mediaFilter !== "all" &&
      highlightedCreation.kind !== mediaFilter
    ) {
      setMediaFilter(highlightedCreation.kind);
      return;
    }
    const animationFrame = window.requestAnimationFrame(() => {
      const element = document.getElementById(`creation-${highlightedTask}`);
      element?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(animationFrame);
  }, [
    creations,
    highlightedExists,
    highlightedTask,
    mediaFilter,
  ]);

  useEffect(() => {
    if (generatorPreset.id === 0) return;
    const animationFrame = window.requestAnimationFrame(() => {
      document
        .getElementById("create-generator")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(animationFrame);
  }, [generatorPreset.id]);

  const useGeneratorPreset = (
    preset: Omit<GeneratorPreset, "id">,
  ) => {
    setGeneratorPreset({
      ...preset,
      id: Date.now(),
    });
  };

  const filtered = creations.filter((item) => {
    if (mediaFilter !== "all" && item.kind !== mediaFilter) return false;
    if (
      query.trim() &&
      !item.prompt.toLowerCase().includes(query.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <section className="relative min-h-[calc(100vh-4rem)] overflow-hidden bg-[#040806] text-white">
      <style jsx global>{`
        @keyframes shimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -80% 0; }
        }
        @keyframes progress {
          0%, 100% { transform: translateX(-110%); }
          50% { transform: translateX(210%); }
        }
      `}</style>
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_10%_0%,rgba(16,185,129,.16),transparent_30%),radial-gradient(circle_at_95%_15%,rgba(34,211,238,.09),transparent_25%)]" />

      <div className="relative mx-auto w-full max-w-[1680px] px-4 pb-24 pt-7 sm:px-6 sm:pt-10 lg:px-10 xl:px-14">
        <div className="rounded-[28px] border border-white/[0.08] bg-[radial-gradient(circle_at_20%_0%,rgba(52,211,153,.1),transparent_38%),rgba(255,255,255,.02)] p-2 shadow-[0_30px_90px_rgba(0,0,0,.28)] sm:p-4">
          <UploadSection
            key={generatorPreset.id}
            embedded
            redirectToCreateOnStart={false}
            initialMedia={generatorPreset.media}
            initialReferenceUrl={generatorPreset.referenceUrl}
            initialPrompt={generatorPreset.prompt}
            initialAspectRatio={generatorPreset.aspectRatio}
            initialVideoMode={generatorPreset.videoMode}
            initialImageModel={generatorPreset.imageModel}
            initialVideoModelId={generatorPreset.videoModelId}
          />
        </div>

        <div className="sticky top-16 z-20 -mx-4 mt-6 border-y border-white/[0.07] bg-[#07100b]/96 px-4 py-3 shadow-[0_18px_50px_rgba(0,0,0,.18)] backdrop-blur-sm sm:mx-0 sm:rounded-2xl sm:border sm:bg-[#07100b]/88 sm:px-3 sm:backdrop-blur-xl">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="inline-flex w-fit items-center rounded-xl border border-white/[0.09] bg-black/25 p-1">
                {(["all", "video", "image"] as const).map((filter) => (
                  <button
                    key={filter}
                    type="button"
                    onClick={() => setMediaFilter(filter)}
                    className={`h-9 min-w-20 shrink-0 rounded-lg px-4 text-xs font-black transition ${
                      mediaFilter === filter
                        ? "bg-white/[0.12] text-white shadow-sm"
                        : "text-white/42 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    <span>{filter === "all"
                      ? copy.all
                      : filter === "video"
                        ? copy.videos
                        : copy.images}</span>
                  </button>
                ))}
            </div>
            <label className="relative block w-full xl:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/30" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={copy.search}
                className="h-10 w-full rounded-xl border border-white/[0.08] bg-black/25 pl-9 pr-3 text-xs font-semibold text-white outline-none placeholder:text-white/25 focus:border-emerald-300/30 focus:ring-2 focus:ring-emerald-300/10"
              />
            </label>
          </div>
        </div>

        <div className="mt-7 flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-200/45">
              {mediaFilter === "all"
                ? copy.all
                : mediaFilter === "video"
                  ? copy.videos
                  : copy.images}
            </p>
            <p className="mt-1 text-sm font-bold text-white/70">
              {filtered.length} {copy.results}
            </p>
          </div>
        </div>

        {filtered.length > 0 ? (
          <div className="mt-4 flex w-full max-w-[620px] flex-col items-start gap-7 xl:max-w-[1180px]">
            {filtered.map((item) => (
              <CreationCard
                key={`${item.kind}-${item.id}`}
                item={item}
                locale={locale}
                copy={copy}
                highlighted={item.id === highlightedTask}
                onUsePreset={useGeneratorPreset}
                onOpen={() => setSelectedCreation(item)}
              />
            ))}
          </div>
        ) : (
          <div className="mt-4 grid min-h-[430px] place-items-center rounded-[30px] border border-dashed border-emerald-300/15 bg-white/[0.025] px-6 text-center">
            <div className="max-w-sm">
              <span className="mx-auto grid size-16 place-items-center rounded-2xl border border-emerald-300/15 bg-emerald-300/[0.07] text-emerald-200 shadow-[0_18px_50px_rgba(0,0,0,.25)]">
                <Sparkles className="size-7" />
              </span>
              <h2 className="mt-5 text-xl font-black">{copy.emptyTitle}</h2>
              <p className="mt-2 text-sm font-semibold leading-6 text-emerald-50/42">
                {copy.emptyBody}
              </p>
              <Link
                href={"/#upload-section" as any}
                className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-300 px-5 text-xs font-black text-emerald-950 transition hover:bg-emerald-200"
              >
                <WandSparkles className="size-4" />
                <span>{copy.createImage}</span>
              </Link>
            </div>
          </div>
        )}
      </div>

      <CreationDetailsDialog
        item={selectedCreation}
        locale={locale}
        copy={copy}
        onClose={() => setSelectedCreation(null)}
        onUsePreset={useGeneratorPreset}
      />
    </section>
  );
}
