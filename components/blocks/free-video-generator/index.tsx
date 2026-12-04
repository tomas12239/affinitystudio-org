"use client";

import { videoBrowserSignalHeaders } from "@/lib/video-browser-signal-headers";

import { useEffect, useState, useRef } from "react";
import { Client } from "@gradio/client";
import { useTranslations } from "next-intl";
import { Check, Loader2, Upload, X, Download, RefreshCw, Sparkles, Film } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { downloadVideo } from "@/utils/downloadVideo";
import { useAppContext } from "@/contexts/app";
import ShareCreation from "@/components/share/share-creation";
import HuggingFaceQuotaConnection from "@/components/huggingface/hf-quota-connection";
import HuggingFaceFailureConnectionCta from "@/components/huggingface/hf-failure-connection-cta";
import HuggingFaceConnectShortcut from "@/components/huggingface/hf-connect-shortcut";
import { trackAnalyticsEvent } from "@/lib/analytics";

type ModelId =
  | "ltx-turbo"
  | "ltx-2-3"
  | "ltx-2-3-f2lf"
  | "ltx-distilled"
  | "ltx-zerogpu"
  | "nava"
  | "presales-i2v"
  | "wan-fast"
  | "wan-14b"
  | "wan-5b-backup"
  | "wan-unified"
  | "svd-i2v"
  | "hunyuan-i2v";
type AspectRatio = "16:9" | "9:16" | "1:1";
type VideoMode = "text-to-video" | "image-to-video";

async function connectGradioClient(spaceId: string) {
  return Client.connect(spaceId, {
    events: ["data", "status"],
    credentials: "same-origin",
  });
}

interface ModelConfig {
  label: string;
  spaceId: string;
  fallbackSpaceId?: string;
  apiName: string;
  supportsImageToVideo: boolean;
  supportsTextToVideo: boolean;
}

const MODEL_CONFIGS: Record<ModelId, ModelConfig & { id: ModelId }> = {
  "wan-fast": {
    id: "wan-fast",
    label: "Wan 2.2 5B Fast",
    spaceId: "KingNish/wan2-2-fast",
    apiName: "/generate_video",
    supportsTextToVideo: true,
    supportsImageToVideo: true,
  },
  "wan-14b": {
    id: "wan-14b",
    label: "Wan 2.2 14B",
    spaceId: "zerogpu-aoti/wan2-2-fp8da-aoti-faster",
    fallbackSpaceId: "luca115/wan2-2-fp8da-aoti-faster",
    apiName: "/generate_video",
    supportsTextToVideo: false,
    supportsImageToVideo: true,
  },
  "ltx-turbo": {
    id: "ltx-turbo",
    label: "LTX 2 Distilled Turbo",
    spaceId: "alexnasa/ltx-2-TURBO",
    apiName: "/generate_video",
    supportsTextToVideo: true,
    supportsImageToVideo: true,
  },
  "ltx-2-3": {
    id: "ltx-2-3",
    label: "LTX Video 2.3 Distilled",
    spaceId: "Lightricks/LTX-2-3",
    apiName: "/generate_video",
    supportsTextToVideo: true,
    supportsImageToVideo: true,
  },
  "ltx-2-3-f2lf": {
    id: "ltx-2-3-f2lf",
    label: "LTX-2.3 First-Last Frame",
    spaceId: "linoyts/LTX-2-3-First-Last-Frame",
    apiName: "/generate_video",
    supportsTextToVideo: true,
    supportsImageToVideo: true,
  },
  "ltx-distilled": {
    id: "ltx-distilled",
    label: "LTX Video 0.9.8 13B Distilled",
    spaceId: "Lightricks/ltx-video-distilled",
    apiName: "/text_to_video",
    supportsTextToVideo: true,
    supportsImageToVideo: true,
  },
  "ltx-zerogpu": {
    id: "ltx-zerogpu",
    label: "LTX Video ZeroGPU",
    spaceId: "DeepRat/LTX-Video-ZeroGPU-Optimized",
    apiName: "/text_to_video",
    supportsTextToVideo: true,
    supportsImageToVideo: true,
  },
  nava: {
    id: "nava",
    label: "NAVA Text/Image to Video",
    spaceId: "prithivMLmods/NAVA-Text-to-Video",
    apiName: "/infer_fn",
    supportsTextToVideo: true,
    supportsImageToVideo: true,
  },
  "presales-i2v": {
    id: "presales-i2v",
    label: "Wan Image to Video",
    spaceId: "preSalesAIAutomation/imagetovideo",
    apiName: "/generate_video_sync",
    supportsTextToVideo: false,
    supportsImageToVideo: true,
  },
  "wan-5b-backup": {
    id: "wan-5b-backup",
    label: "Wan 2.2 5B ZeroGPU",
    spaceId: "Upsampler/wan-2-2-5b-video",
    apiName: "/generate_video",
    supportsTextToVideo: true,
    supportsImageToVideo: true,
  },
  "wan-unified": {
    id: "wan-unified",
    label: "Wan 2.2 Unified",
    spaceId: "OpenKing/wan2-video-generation",
    apiName: "/generate_video",
    supportsTextToVideo: true,
    supportsImageToVideo: true,
  },
  "svd-i2v": {
    id: "svd-i2v",
    label: "Stable Video Diffusion",
    spaceId: "mediasynthesismuseum/stable-video-diffusion",
    apiName: "/video",
    supportsTextToVideo: false,
    supportsImageToVideo: true,
  },
  "hunyuan-i2v": {
    id: "hunyuan-i2v",
    label: "Hunyuan Video 1.5",
    spaceId: "multimodalart/Hunyuan-Video-1-5",
    apiName: "/generate",
    supportsTextToVideo: false,
    supportsImageToVideo: true,
  },
};

const MODEL_ORDER: ModelId[] = [
  "wan-fast",
  "wan-14b",
  "ltx-turbo",
  "ltx-2-3",
  "ltx-2-3-f2lf",
  "ltx-distilled",
  "ltx-zerogpu",
  "nava",
  "presales-i2v",
  "wan-5b-backup",
  "wan-unified",
  "svd-i2v",
  "hunyuan-i2v",
];
const SELECTABLE_MODEL_ORDER: ModelId[] = ["ltx-turbo", "wan-fast", "wan-14b"];

const ASPECT_RATIO_SIZE: Record<AspectRatio, { width: number; height: number }> = {
  "16:9": { width: 1024, height: 576 },
  "9:16": { width: 576, height: 1024 },
  "1:1": { width: 896, height: 896 },
};

function getSpaceBaseUrl(spaceId: string) {
  return `https://${spaceId.toLowerCase().replace("/", "-")}.hf.space`;
}

function extractVideoUrl(data: any, spaceId: string): string | null {
  if (!data) return null;
  const item = data?.[0];
  if (typeof item === "string") return item;
  if (item?.video?.url) return item.video.url;
  if (item?.video?.path) return buildSpaceFileUrl(spaceId, item.video.path);
  if (item?.url) return item.url;
  if (item?.video) return extractVideoUrl([item.video], spaceId);
  if (item?.data) return extractVideoUrl(item.data, spaceId);
  if (item?.path) {
    return String(item.path).startsWith("http")
      ? item.path
      : buildSpaceFileUrl(spaceId, item.path);
  }
  return null;
}

function buildSpaceFileUrl(spaceId: string, path: string) {
  if (path.startsWith("http")) return path;
  const normalizedPath = path.startsWith("/") ? path : `/gradio_api/file=${path}`;
  return `${getSpaceBaseUrl(spaceId)}${normalizedPath}`;
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null) {
    const payload = error as { title?: string; message?: string; error?: string };
    return [payload.title, payload.message, payload.error]
      .filter((item): item is string => Boolean(item))
      .join(" - ");
  }
  return String(error);
}

function getAnalyticsErrorCode(message: string) {
  if (/daily_limit_exceeded/i.test(message)) return "daily_limit_exceeded";
  if (/limit_check_failed/i.test(message)) return "limit_check_failed";
  if (/hf_connection_expired/i.test(message)) return "hf_connection_expired";
  if (/hf_quota_exhausted/i.test(message)) return "hf_quota_exhausted";
  if (/quota|ZeroGPU|GPU quota|rate.?limit/i.test(message)) return "provider_busy";
  if (/NSFW|unsafe|flagged|moderation/i.test(message)) return "sensitive_content";
  if (/timeout|sleeping|cold start/i.test(message)) return "timeout";
  if (/Failed to fetch|NetworkError|Load failed|AbortError/i.test(message)) {
    return "network_error";
  }
  return "generation_failed";
}

async function predictVideo({
  model,
  spaceId,
  prompt,
  image,
  size,
}: {
  model: ModelConfig & { id: ModelId };
  spaceId: string;
  prompt: string;
  image: File | null;
  size: { width: number; height: number };
}) {
  const client = await connectGradioClient(spaceId);

  if (model.id === "ltx-turbo") {
    const result = await client.predict(model.apiName, {
      first_frame: image,
      end_frame: null,
      prompt,
      input_video: null,
      generation_mode: image ? "Image-to-Video" : "Text-to-Video",
      enhance_prompt: true,
      seed: 42,
      randomize_seed: true,
      height: size.height,
      width: size.width,
      camera_lora: "No LoRA",
      audio_path: null,
    });

    return extractVideoUrl(result.data, spaceId);
  }

  if (model.id === "ltx-2-3") {
    const result = await client.predict(model.apiName, {
      input_image: image,
      prompt,
      duration: 3,
      enhance_prompt: false,
      seed: 42,
      randomize_seed: true,
      height: size.height,
      width: size.width,
    });

    return extractVideoUrl(result.data, spaceId);
  }

  if (model.id === "ltx-2-3-f2lf") {
    const result = await client.predict(model.apiName, {
      first_image: image,
      last_image: null,
      input_audio: null,
      prompt,
      duration: 3,
      enhance_prompt: false,
      seed: 42,
      randomize_seed: true,
      height: size.height,
      width: size.width,
    });

    return extractVideoUrl(result.data, spaceId);
  }

  if (model.id === "ltx-distilled") {
    const result = await client.predict(
      image ? "/image_to_video" : "/text_to_video",
      {
        prompt,
        negative_prompt: "worst quality, inconsistent motion, blurry, jittery, distorted",
        input_image_filepath: image,
        input_video_filepath: null,
        height_ui: size.height,
        width_ui: size.width,
        mode: image ? "image-to-video" : "text-to-video",
        duration_ui: 2,
        ui_frames_to_use: 9,
        seed_ui: 42,
        randomize_seed: true,
        ui_guidance_scale: 1,
        improve_texture_flag: true,
      }
    );

    return extractVideoUrl(result.data, spaceId);
  }

  if (model.id === "wan-14b") {
    const result = await client.predict(model.apiName, {
      input_image: image,
      prompt,
      steps: 12,
      negative_prompt: "blurry, low quality, distorted, ugly",
      duration_seconds: 3.5,
      guidance_scale: 1,
      guidance_scale_2: 3,
      seed: 42,
      randomize_seed: true,
    });

    return extractVideoUrl(result.data, spaceId);
  }

  if (model.id === "nava") {
    const result = await client.predict(model.apiName, {
      user_prompt: prompt,
      rewritten_prompt: prompt,
      image_file: image,
      spk_wav_1: null,
      spk_wav_2: null,
      steps: 4,
      duration_sec: 3,
      aspect_ratio: size.width >= size.height ? "16:9" : "9:16",
    });

    return extractVideoUrl(result.data, spaceId);
  }

  if (model.id === "presales-i2v") {
    const result = await client.predict(model.apiName, {
      input_image: image,
      prompt,
      steps: 8,
      negative_prompt: "blurry, low quality, distorted, ugly",
      duration_seconds: 3,
      guidance_scale: 1,
      guidance_scale_2: 3,
      seed: 42,
      randomize_seed: true,
    });

    return extractVideoUrl(result.data, spaceId);
  }

  const result = await client.predict(model.apiName, {
    input_image: image,
    prompt,
    height: size.height,
    width: size.width,
    negative_prompt: "blurry, low quality, distorted, ugly",
    duration_seconds: 3,
    guidance_scale: 0,
    steps: 4,
    seed: 42,
    randomize_seed: true,
  });

  return extractVideoUrl(result.data, spaceId);
}

async function generateWithFallback({
  selectedModel,
  prompt,
  image,
  size,
}: {
  selectedModel: ModelConfig & { id: ModelId };
  prompt: string;
  image: File | null;
  size: { width: number; height: number };
}) {
  const compatibleModels = MODEL_ORDER.map((id) => MODEL_CONFIGS[id]).filter(
    (model) => (image ? model.supportsImageToVideo : model.supportsTextToVideo)
  );
  const selectedIsCompatible = image
    ? selectedModel.supportsImageToVideo
    : selectedModel.supportsTextToVideo;
  const candidates = [
    ...(selectedIsCompatible ? [selectedModel] : []),
    ...compatibleModels.filter((model) => model.id !== selectedModel.id),
  ].filter(
    (model, index, list) =>
      list.findIndex((item) => item.id === model.id) === index
  );

  let lastError: unknown;
  let quotaError: unknown;

  for (const model of candidates) {
    const spaceIds = [model.spaceId, model.fallbackSpaceId].filter(
      (spaceId): spaceId is string => Boolean(spaceId)
    );

    for (const spaceId of spaceIds) {
      try {
        const videoUrl = await predictVideo({
          model,
          spaceId,
          prompt,
          image,
          size,
        });

        if (!videoUrl) {
          throw new Error("No video URL returned");
        }

        return { videoUrl, model };
      } catch (error) {
        lastError = error;
        const message = getErrorMessage(error);
        if (/NSFW|unsafe|flagged|moderation|safety|policy|violate/i.test(message)) {
          throw error;
        }
        if (/quota|ZeroGPU|GPU quota|rate.?limit|exceeded your .*quota/i.test(message)) {
          quotaError = error;
        }
      }
    }
  }

  throw quotaError || lastError || new Error("Video generation failed");
}

export default function FreeVideoGenerator({
  embedded = false,
}: {
  embedded?: boolean;
} = {}) {
  const t = useTranslations("generator");
  const { setShowPricingModal } = useAppContext();
  const [videoMode, setVideoMode] = useState<VideoMode>("text-to-video");
  const [modelId, setModelId] = useState<ModelId>("ltx-turbo");
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("16:9");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [usedModelLabel, setUsedModelLabel] = useState<string | null>(null);
  const [usedModelId, setUsedModelId] = useState<ModelId | null>(null);
  const [downloadCompletedSignal, setDownloadCompletedSignal] = useState(0);

  useEffect(() => {
    setDownloadCompletedSignal(0);
  }, [videoUrl]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hfConnected, setHfConnected] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const model = MODEL_CONFIGS[modelId];
  const isImageMode = videoMode === "image-to-video";
  const availableModels = SELECTABLE_MODEL_ORDER.map((id) => MODEL_CONFIGS[id]).filter((item) =>
    isImageMode ? item.supportsImageToVideo : item.supportsTextToVideo
  );
  const canGenerate = !isGenerating;

  function handleModeChange(value: string) {
    const nextMode = value as VideoMode;
    setVideoMode(nextMode);
    setVideoUrl(null);
    setError(null);
    if (nextMode === "text-to-video" && modelId === "wan-14b") {
      setModelId("wan-fast");
    }
  }

  function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.type)) {
      toast.error(<span>{t("errors.image_type")}</span>);
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error(<span>{t("errors.image_too_large")}</span>);
      return;
    }

    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setVideoUrl(null);
    setError(null);
  }

  function handleRemoveImage() {
    setImageFile(null);
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function handleGenerate() {
    if (!prompt.trim()) {
      toast.error(<span>{t("errors.prompt_required")}</span>);
      return;
    }
    if (isImageMode && !imageFile) {
      toast.error(<span>{t("errors.image_required")}</span>);
      return;
    }
    if (prompt.length > 900) {
      toast.error(<span>{t("errors.prompt_too_long")}</span>);
      return;
    }

    const analyticsContext = {
      entryPoint: embedded ? "homepage_tab" : "dedicated_page",
      mode: videoMode,
      modelId: model.id,
      aspectRatio,
      hfConnected,
    };
    trackAnalyticsEvent("free_video_generation_started", analyticsContext);

    setIsGenerating(true);
    setVideoUrl(null);
    setUsedModelLabel(null);
    setUsedModelId(null);
    setError(null);

    try {
      const limitResponse = await fetch("/api/free-video-limit", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...videoBrowserSignalHeaders() },
        body: JSON.stringify({ prompt: prompt.trim() }),
      });
      const limitResult = (await limitResponse.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (
        limitResponse.status === 429 &&
        limitResult?.error === "daily_limit_exceeded"
      ) {
        trackAnalyticsEvent("free_video_generation_failed", {
          ...analyticsContext,
          errorCode: "daily_limit_exceeded",
          stage: "daily_limit",
        });
        const message = t("errors.daily_limit_exceeded");
        setError(message);
        toast.info(<span>{message}</span>);
        setShowPricingModal(true);
        return;
      }

      if (!limitResponse.ok) {
        throw new Error(limitResult?.error || "limit_check_failed");
      }

      const size = ASPECT_RATIO_SIZE[aspectRatio];
      const image = isImageMode ? imageFile : null;

      let result: {
        videoUrl: string;
        model: ModelConfig & { id: ModelId };
      };

      if (hfConnected) {
        const formData = new FormData();
        formData.set("prompt", prompt.trim());
        formData.set("modelId", model.id);
        formData.set("aspectRatio", aspectRatio);
        if (image) formData.set("image", image);

        const generationResponse = await fetch(
          "/api/huggingface/free-video/generate",
          {
            method: "POST",
            credentials: "same-origin",
            headers: videoBrowserSignalHeaders(),
            body: formData,
          },
        );
        const generationResult = (await generationResponse.json().catch(() => null)) as
          | {
              success?: boolean;
              error?: string;
              videoUrl?: string;
              modelId?: ModelId;
            }
          | null;

        if (!generationResponse.ok || !generationResult?.videoUrl) {
          throw new Error(generationResult?.error || "generation_failed");
        }

        const returnedModelId = generationResult.modelId || model.id;
        result = {
          videoUrl: generationResult.videoUrl,
          model: MODEL_CONFIGS[returnedModelId],
        };
      } else {
        result = await generateWithFallback({
          selectedModel: model,
          prompt: prompt.trim(),
          image,
          size,
        });
      }

      setVideoUrl(result.videoUrl);
      setUsedModelLabel(result.model.label);
      setUsedModelId(result.model.id);
      trackAnalyticsEvent("free_video_generation_succeeded", {
        ...analyticsContext,
        deliveredModelId: result.model.id,
        deliveryType: hfConnected ? "hf_oauth" : "guest_fallback",
      });
      toast.success(<span>{t("success")}</span>);
    } catch (err) {
      const msg = getErrorMessage(err);
      trackAnalyticsEvent("free_video_generation_failed", {
        ...analyticsContext,
        errorCode: getAnalyticsErrorCode(msg),
        stage: "generation",
      });
      console.error("[free-video-generate]", err);

      if (/hf_connection_expired/i.test(msg)) {
        setError(t("errors.hf_connection_expired"));
        setHfConnected(false);
        window.dispatchEvent(new Event("affinitystudio:hf-session-expired"));
      } else if (/hf_quota_exhausted/i.test(msg)) {
        setError(t("errors.hf_quota_exhausted"));
      } else if (/quota|ZeroGPU|GPU quota|rate.?limit/i.test(msg)) {
        setError(t("errors.busy"));
      } else if (/prompt_adult_content_not_supported|prompt_sexualized_minor_not_supported|NSFW|unsafe|flagged|moderation/i.test(msg)) {
        setError(t("errors.nsfw"));
      } else if (/timeout|sleeping|cold start/i.test(msg)) {
        setError(t("errors.timeout"));
      } else {
        setError(t("errors.generation_failed"));
      }
      toast.error(<span>{t("errors.generation_failed")}</span>);
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleDownload() {
    if (!videoUrl || isDownloading) return;
    setIsDownloading(true);
    try {
      await downloadVideo(videoUrl, `affinitystudio-free-video-${Date.now()}.mp4`);
      toast.success(<span>{t("download")}</span>);
      setDownloadCompletedSignal(Date.now());
    } catch {
      toast.error(<span>{t("errors.generation_failed")}</span>);
    } finally {
      setIsDownloading(false);
    }
  }

  return (
    <section
      className={
        embedded
          ? "relative text-white"
          : "relative overflow-hidden bg-black pb-10 pt-6 text-white md:pb-16 md:pt-10"
      }
    >
      {!embedded ? (
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(16,185,129,0.18),transparent_45%),radial-gradient(circle_at_85%_18%,rgba(45,212,191,0.11),transparent_28%),linear-gradient(180deg,#000000_0%,#06110c_48%,#000000_100%)]" />
      ) : null}
      <div
        className={
          embedded
            ? "relative z-10 mx-auto w-full"
            : "container relative z-10 mx-auto px-6"
        }
      >
        <div className={embedded ? "mx-auto max-w-[1680px]" : "mx-auto max-w-4xl"}>
          {/* Section title */}
          {!embedded ? (
            <div className="mb-6 text-center md:mb-8">
              <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-4 py-1.5 text-sm font-bold text-emerald-300 shadow-sm shadow-black/20">
                <Sparkles className="size-4" />
                <span>{t("badge")}</span>
              </div>
              <h1 className="mb-3 text-3xl font-black tracking-tight text-white md:text-4xl lg:text-5xl">
                <span>{t("hero_title")}</span>
              </h1>
              <p className="mx-auto max-w-2xl text-base leading-relaxed text-slate-400 md:text-lg">
                <span>{t("description")}</span>
              </p>
            </div>
          ) : null}

          {/* Generator card */}
          <Card className="relative overflow-hidden border border-white/10 bg-[#0b100e]/95 p-6 text-white shadow-2xl shadow-black/50 backdrop-blur-md md:p-8">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-400 via-lime-300 to-emerald-400" />
            <div className="pointer-events-none absolute -right-24 -top-24 size-56 rounded-full bg-emerald-400/10 blur-3xl" />
            <div className="space-y-6">
              <HuggingFaceQuotaConnection
                id="free-video-hf-connection"
                analyticsSurface="free_video"
                onConnectionChange={setHfConnected}
              />

              {/* Model selector */}
              <Tabs value={videoMode} onValueChange={handleModeChange}>
                <TabsList className="grid h-auto min-h-12 w-full grid-cols-2 rounded-xl border border-white/10 bg-black/35 p-1">
                  <TabsTrigger
                    value="text-to-video"
                    className="min-h-10 rounded-lg px-2 text-sm font-bold text-slate-400 data-[state=active]:bg-emerald-500 data-[state=active]:text-white"
                  >
                    <span>{t("tabs.text_to_video")}</span>
                  </TabsTrigger>
                  <TabsTrigger
                    value="image-to-video"
                    className="min-h-10 rounded-lg px-2 text-sm font-bold text-slate-400 data-[state=active]:bg-emerald-500 data-[state=active]:text-white"
                  >
                    <span>{t("tabs.image_to_video")}</span>
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              {isImageMode ? (
                <div>
                  <label className="mb-2 block text-sm font-black uppercase tracking-[0.12em] text-emerald-200/65">
                    <span>{t("image_label")}</span>
                  </label>
                  {imagePreview ? (
                    <div className="relative inline-block">
                      <img
                        src={imagePreview}
                        alt="Preview"
                        className="h-32 w-32 object-cover rounded-lg border border-white/10"
                      />
                      <button
                        onClick={handleRemoveImage}
                        className="absolute -top-2 -right-2 bg-destructive text-destructive-foreground rounded-full p-1 shadow-md hover:bg-destructive/90 transition-colors"
                        type="button"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="cursor-pointer rounded-2xl border-2 border-dashed border-emerald-300/20 bg-emerald-300/[0.06] p-8 text-center transition-colors hover:border-emerald-300/45 hover:bg-emerald-300/[0.1]"
                    >
                      <Upload className="w-8 h-8 mx-auto mb-2 text-emerald-300" />
                      <p className="text-sm font-bold text-white">
                        <span>{t("image_upload_text")}</span>
                      </p>
                      <p className="text-xs text-slate-400 mt-1">
                        <span>{t("image_formats")}</span>
                      </p>
                    </div>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={handleImageUpload}
                  />
                </div>
              ) : null}

              <div>
                <label className="mb-2 block text-sm font-black uppercase tracking-[0.12em] text-emerald-200/65">
                  <span>{t("model_label")}</span>
                </label>
                <Select value={modelId} onValueChange={(v: ModelId) => setModelId(v)}>
                  <SelectTrigger className="w-full border-white/10 bg-black/35 text-white shadow-inner shadow-black/30 md:w-72">
                    <SelectValue placeholder={t("model_placeholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {availableModels.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        <span>
                          {item.id === "ltx-turbo"
                            ? t("models.ltx_turbo")
                            : item.id === "wan-fast"
                              ? t("models.wan_fast")
                              : item.id === "wan-14b"
                                ? t("models.wan_14b")
                                : item.label}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Prompt */}
              <div>
                <label className="mb-2 block text-sm font-black uppercase tracking-[0.12em] text-emerald-200/65">
                  <span>{t("prompt_label")}</span>
                </label>
                <Textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    isImageMode
                      ? t("image_prompt_placeholder")
                      : t("prompt_placeholder")
                  }
                  className="min-h-[120px] resize-y rounded-2xl border-white/10 bg-black/35 p-5 text-base text-white shadow-inner shadow-black/30 placeholder:text-slate-500 focus-visible:ring-emerald-400/30"
                  maxLength={900}
                />
                <p className="text-xs text-slate-500 text-right mt-1">
                  {prompt.length}/900
                </p>
              </div>

              {/* Aspect ratio */}
              <div>
                <label className="mb-2 block text-sm font-black uppercase tracking-[0.12em] text-emerald-200/65">
                  <span>{t("aspect_ratio_label")}</span>
                </label>
                <Select value={aspectRatio} onValueChange={(v: AspectRatio) => setAspectRatio(v)}>
                  <SelectTrigger className="w-full border-white/10 bg-black/35 text-white shadow-inner shadow-black/30 md:w-72">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="16:9">
                      <span>{t("aspect_ratios.16_9")}</span>
                    </SelectItem>
                    <SelectItem value="9:16">
                      <span>{t("aspect_ratios.9_16")}</span>
                    </SelectItem>
                    <SelectItem value="1:1">
                      <span>{t("aspect_ratios.1_1")}</span>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Generate button */}
              <Button
                onClick={handleGenerate}
                disabled={!canGenerate}
                className="min-h-12 h-auto w-full whitespace-normal rounded-xl bg-emerald-400 px-4 py-3 text-center text-sm font-black leading-tight text-emerald-950 shadow-lg shadow-emerald-950/30 hover:bg-emerald-300 sm:h-12 sm:text-base"
                size="lg"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="mr-2 size-5 shrink-0 animate-spin" />
                    <span>{t("generating_button")}</span>
                  </>
                ) : (
                  <>
                    <Film className="mr-2 size-5 shrink-0" />
                    <span className="min-w-0 break-words">{isImageMode
                      ? t("generate_image_to_video_button")
                      : t("generate_button")}</span>
                  </>
                )}
              </Button>

              {/* Loading state */}
              {isGenerating && (
                <div className="text-center py-8">
                  <Loader2 className="w-10 h-10 mx-auto mb-4 animate-spin text-emerald-300" />
                  <p className="text-slate-400"><span>{t("result_loading")}</span></p>
                  {hfConnected ? (
                    <p className="mt-2 text-xs font-semibold text-emerald-200/70">
                      <span>{t("hf.loading_connected")}</span>
                    </p>
                  ) : (
                    <HuggingFaceConnectShortcut
                      connected={false}
                      connectionId="free-video-hf-connection"
                      connectLabel={t("hf.connect_button")}
                      connectedLabel={t("hf.connected_button")}
                      testId="hf-loading-connect-button"
                      className="mx-auto mt-3"
                    />
                  )}
                </div>
              )}

              {/* Error state */}
              {error && !isGenerating && (
                <Card className="p-4 bg-destructive/10 border-destructive/30 text-white">
                  <p className="text-destructive text-sm"><span>{error}</span></p>
                  <HuggingFaceFailureConnectionCta
                    connected={hfConnected}
                    connectionId="free-video-hf-connection"
                    summary={t(
                      hfConnected
                        ? "hf.connected_summary"
                        : "hf.failure_connect_prompt",
                    )}
                    connectLabel={t("hf.connect_button")}
                    connectedLabel={t("hf.connected_button")}
                  />
                </Card>
              )}

              {/* Result video */}
              {videoUrl && !isGenerating && (
                <div className="space-y-4">
                  <h3 className="text-lg font-bold text-white"><span>{t("result_title")}</span></h3>
                  {usedModelLabel ? (
                    <p className="text-sm text-slate-400">
                      <span>{t("model_used", { model: usedModelLabel })}</span>
                    </p>
                  ) : null}
                  <div className="rounded-lg overflow-hidden bg-black/50 border border-white/10">
                    <video
                      src={videoUrl}
                      controls
                      autoPlay
                      loop
                      playsInline
                      className="w-full max-h-[500px] mx-auto"
                    />
                  </div>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Button
                      variant="outline"
                      type="button"
                      onClick={handleDownload}
                      disabled={isDownloading}
                      className="min-h-10 h-auto whitespace-normal border-white/10 bg-white/[0.05] px-4 py-2 text-center leading-tight text-white hover:border-emerald-300/30 hover:bg-emerald-300/10"
                    >
                      {isDownloading ? <Loader2 className="mr-2 size-4 shrink-0 animate-spin" /> : downloadCompletedSignal ? <Check className="mr-2 size-4 shrink-0" /> : <Download className="mr-2 size-4 shrink-0" />}
                      <span className="min-w-0 break-words">{downloadCompletedSignal ? t("downloaded") : t("download")}</span>
                    </Button>
                    <ShareCreation
                      mediaType="video"
                      mediaUrl={videoUrl}
                      previewUrl={videoUrl}
                      modelId={usedModelId || modelId}
                      modelLabel={usedModelLabel || undefined}
                      aspectRatio={aspectRatio}
                      source="free_video_generator"
                      downloadCompletedSignal={downloadCompletedSignal}
                      buttonClassName="min-h-10 h-auto whitespace-normal px-4 py-2 text-center leading-tight"
                    />
                    <Button
                      variant="secondary"
                      onClick={handleGenerate}
                      className="min-h-10 h-auto whitespace-normal bg-emerald-300/10 px-4 py-2 text-center leading-tight text-emerald-100 hover:bg-emerald-300/15"
                    >
                      <RefreshCw className="mr-2 size-4 shrink-0" />
                      <span className="min-w-0 break-words">{t("try_again")}</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}
