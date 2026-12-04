"use client";
import { ResultVideo } from "@/components/generation/result-video";

import { useState } from "react";
import { Download, ExternalLink, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { downloadVideo } from "@/utils/downloadVideo";
import type { VideoTask } from "@/types/video-task";
import { useAppContext } from "@/contexts/app";
import { findVideoModelById } from "@/lib/video-model-config";

export default function VideoHistoryCard({ task }: { task: VideoTask }) {
  const videoT = useTranslations("video_generator");
  const uploadT = useTranslations("upload");
  const { user, setShowPricingModal } = useAppContext();
  const providerUrl = task.output_video_url || task.generated_video_url || null;
  const storedUrl = task.generated_video_url || task.output_video_url || null;
  const [downloading, setDownloading] = useState(false);
  const requestedModel = task.requested_model_id
    ? findVideoModelById(task.requested_model_id)
    : undefined;


  const onDownload = async () => {
    if (!storedUrl || downloading) return;
    if (!user?.credits?.is_recharged) {
      toast.info(<span>{videoT("upgrade_download")}</span>);
      setShowPricingModal(true);
      return;
    }
    setDownloading(true);
    const toastId = toast.loading(<span>Preparing download…</span>);
    try {
      await downloadVideo(storedUrl, `affinitystudio-video-${task.id}.mp4`);
      toast.success(<span>Download started.</span>, { id: toastId });
    } catch {
      toast.error(<span>Download failed.</span>, { id: toastId });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <article className="overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-sm">
      <div className="aspect-video bg-slate-100">
        {storedUrl ? (
          <ResultVideo preview={providerUrl || storedUrl} stored={storedUrl} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">{task.status}</div>
        )}
      </div>
      <div className="space-y-3 p-4">
        <p className="line-clamp-2 text-sm text-slate-800">{task.prompt}</p>
        <p className="text-xs text-slate-500">{requestedModel?.label || task.requested_model_id || task.model_type} · {task.resolution} · {task.duration} · {task.credits_used || 0} credits</p>
        {storedUrl && <button type="button" onClick={onDownload} disabled={downloading} className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-white transition hover:bg-emerald-600 disabled:opacity-60">{downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}<span>{user?.credits?.is_recharged ? videoT("download") : videoT("upgrade_download")}</span></button>}
        {task.status === "failed" && <div className="rounded-lg bg-rose-50 p-2 text-xs text-rose-600"><p><span>{uploadT("failure_preview.messages.generation_failed_refunded")}</span></p><p className="mt-1 font-semibold"><span>{uploadT("failure_preview.refund_note")}</span></p></div>}
      </div>
    </article>
  );
}
