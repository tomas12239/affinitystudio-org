"use client";

import { generateReviewedFreeImage } from "@/lib/reviewed-free-image-fetch";
import { videoBrowserSignalHeaders } from "@/lib/video-browser-signal-headers";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Client } from "@gradio/client";
import {
  ArrowLeft,
  Loader2,
  Sparkles,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { toast } from "sonner";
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
import { useAppContext } from "@/contexts/app";
import ImageResultActions from "@/components/image-result-actions";
import type { ImageToVideoHandoff } from "@/components/image-result-actions";
import UploadSection from "@/components/blocks/upload-section";
import HuggingFaceQuotaConnection from "@/components/huggingface/hf-quota-connection";
import HuggingFaceFailureConnectionCta from "@/components/huggingface/hf-failure-connection-cta";
import HuggingFaceConnectShortcut from "@/components/huggingface/hf-connect-shortcut";

type ModelId =
  | "zimage"
  | "qwen"
  | "qwen-official"
  | "animagine-xl-4"
  | "krea-2-turbo"
  | "flux-klein-9b-kv"
  | "ideogram-4"
  | "qwen-edit-fast"
  | "qwen-edit-official"
  | "flux2-klein-9b"
  | "flux2-klein-4b"
  | "ernie";
type AspectRatio = "1:1" | "9:16" | "16:9";
type ImageMode = "text-to-image" | "image-editor";

async function connectGradioClient(spaceId: string) {
  return Client.connect(spaceId, {
    events: ["data", "status"],
    credentials: "same-origin",
  });
}

type GradioClient = Awaited<ReturnType<typeof connectGradioClient>>;

interface ModelConfig {
  id: ModelId;
  labelKey: string;
  spaceId: string;
  apiName: string;
  supportsAspectRatio: boolean;
  timeoutMs: number;
  supportsTextToImage: boolean;
  supportsImageEdit: boolean;
  isSelectable?: boolean;
}

const MODEL_CONFIGS: ModelConfig[] = [
  {
    id: "zimage",
    labelKey: "zimage",
    spaceId: "mrfakename/Z-Image-Turbo",
    apiName: "/generate_image",
    supportsAspectRatio: true,
    timeoutMs: 180000,
    supportsTextToImage: true,
    supportsImageEdit: false,
    isSelectable: true,
  },
  {
    id: "qwen",
    labelKey: "qwen",
    spaceId: "mcp-tools/Qwen-Image-Fast",
    apiName: "/generate_image",
    supportsAspectRatio: true,
    timeoutMs: 180000,
    supportsTextToImage: true,
    supportsImageEdit: false,
    isSelectable: true,
  },
  {
    id: "qwen-official",
    labelKey: "qwen_official",
    spaceId: "Qwen/Qwen-Image",
    apiName: "/infer",
    supportsAspectRatio: true,
    timeoutMs: 240000,
    supportsTextToImage: true,
    supportsImageEdit: false,
    isSelectable: true,
  },
  {
    id: "animagine-xl-4",
    labelKey: "animagine_xl_4",
    spaceId: "Asahina2K/animagine-xl-4.0",
    apiName: "/generate",
    supportsAspectRatio: true,
    timeoutMs: 240000,
    supportsTextToImage: true,
    supportsImageEdit: false,
    isSelectable: true,
  },
  {
    id: "krea-2-turbo",
    labelKey: "krea_2_turbo",
    spaceId: "krea/krea-2",
    apiName: "/generate",
    supportsAspectRatio: true,
    timeoutMs: 180000,
    supportsTextToImage: true,
    supportsImageEdit: false,
    isSelectable: true,
  },
  {
    id: "flux-klein-9b-kv",
    labelKey: "flux_klein_9b_kv",
    spaceId: "black-forest-labs/FLUX-Klein-9B-KV",
    apiName: "/generate",
    supportsAspectRatio: true,
    timeoutMs: 240000,
    supportsTextToImage: true,
    supportsImageEdit: false,
    isSelectable: true,
  },
  {
    id: "ideogram-4",
    labelKey: "ideogram_4",
    spaceId: "ideogram-ai/Ideogram4",
    apiName: "/generate",
    supportsAspectRatio: true,
    timeoutMs: 240000,
    supportsTextToImage: true,
    supportsImageEdit: false,
    isSelectable: true,
  },
  {
    id: "qwen-edit-fast",
    labelKey: "qwen",
    spaceId: "multimodalart/Qwen-Image-Edit-Fast",
    apiName: "/infer",
    supportsAspectRatio: false,
    timeoutMs: 180000,
    supportsTextToImage: false,
    supportsImageEdit: true,
  },
  {
    id: "qwen-edit-official",
    labelKey: "qwen",
    spaceId: "Qwen/Qwen-Image-Edit-2511",
    apiName: "/infer",
    supportsAspectRatio: true,
    timeoutMs: 240000,
    supportsTextToImage: false,
    supportsImageEdit: true,
  },
  {
    id: "flux2-klein-9b",
    labelKey: "flux2_klein_9b",
    spaceId: "black-forest-labs/FLUX.2-klein-9B",
    apiName: "/generate",
    supportsAspectRatio: true,
    timeoutMs: 240000,
    supportsTextToImage: true,
    supportsImageEdit: false,
    isSelectable: true,
  },
  {
    id: "flux2-klein-4b",
    labelKey: "flux2_klein_4b",
    spaceId: "black-forest-labs/FLUX.2-klein-4B",
    apiName: "/infer",
    supportsAspectRatio: true,
    timeoutMs: 180000,
    supportsTextToImage: true,
    supportsImageEdit: false,
    isSelectable: true,
  },
  {
    id: "ernie",
    labelKey: "ernie",
    spaceId: "baidu/ERNIE-Image-Turbo",
    apiName: "/generate_image",
    supportsAspectRatio: false,
    timeoutMs: 180000,
    supportsTextToImage: true,
    supportsImageEdit: false,
    isSelectable: true,
  },
];
const SELECTABLE_MODEL_CONFIGS = MODEL_CONFIGS.filter((model) => model.isSelectable);
const TEXT_FALLBACK_MODEL_IDS: ModelId[] = [
  "zimage",
  "qwen",
  "flux2-klein-4b",
];
const MAX_GENERATION_ATTEMPTS = 3;

const ASPECT_RATIO_SIZE: Record<AspectRatio, { width: number; height: number }> = {
  "1:1": { width: 1024, height: 1024 },
  "9:16": { width: 720, height: 1280 },
  "16:9": { width: 1280, height: 720 },
};
const ASPECT_RATIO_OPTIONS: AspectRatio[] = ["1:1", "9:16", "16:9"];
const ANIMAGINE_SIZE: Record<AspectRatio, { width: number; height: number; label: string }> = {
  "1:1": { width: 1024, height: 1024, label: "1024 x 1024" },
  "9:16": { width: 768, height: 1344, label: "768 x 1344" },
  "16:9": { width: 1344, height: 768, label: "1344 x 768" },
};
const ANIMAGINE_NEGATIVE_PROMPT =
  "lowres, bad anatomy, bad hands, text, error, missing finger, extra digits, cropped, worst quality, low quality, signature, watermark, blurry";

class GradioTimeoutError extends Error {
  constructor(spaceId: string, timeoutMs: number) {
    super(
      `The model did not respond within ${Math.round(
        timeoutMs / 1000
      )} seconds. The space (${spaceId}) may be sleeping or overloaded.`
    );
    this.name = "GradioTimeoutError";
  }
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

function getSpaceBaseUrl(spaceId: string) {
  return `https://${spaceId.toLowerCase().replace("/", "-")}.hf.space`;
}

function buildSpaceFileUrl(spaceId: string, path: string) {
  if (path.startsWith("http") || path.startsWith("blob:") || path.startsWith("data:")) {
    return path;
  }
  const normalizedPath = path.startsWith("/") ? path : `/gradio_api/file=${path}`;
  return `${getSpaceBaseUrl(spaceId)}${normalizedPath}`;
}

function extractImageUrl(data: unknown, spaceId: string): string | null {
  if (!Array.isArray(data)) return null;

  const first = data[0] as any;

  if (typeof first === "string") return buildSpaceFileUrl(spaceId, first);
  if (Array.isArray(first)) {
    const image = first[0];
    const url = image?.url || image?.path || null;
    return url ? buildSpaceFileUrl(spaceId, url) : null;
  }
  const url =
    first?.url ||
    first?.path ||
    first?.image?.url ||
    first?.image?.path ||
    first?.value?.url ||
    first?.value?.path ||
    null;
  return url ? buildSpaceFileUrl(spaceId, url) : null;
}

async function withTimeout<T>(
  spaceId: string,
  timeoutMs: number,
  callback: (client: GradioClient) => Promise<T>
) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeout = setTimeout(
      () => reject(new GradioTimeoutError(spaceId, timeoutMs)),
      timeoutMs
    );
  });

  try {
    return await Promise.race([
      (async () => {
        const client = await connectGradioClient(spaceId);
        return callback(client);
      })(),
      timeoutPromise,
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function generateWithModel({
  model,
  prompt,
  aspectRatio,
  image,
}: {
  model: ModelConfig;
  prompt: string;
  aspectRatio: AspectRatio;
  image?: File | null;
}) {
  const size = ASPECT_RATIO_SIZE[aspectRatio];
  const scale = Math.min(1, 1024 / Math.max(size.width, size.height));
  const boundedSize = {
    width: Math.round(size.width * scale),
    height: Math.round(size.height * scale),
  };

  const result = await withTimeout(model.spaceId, model.timeoutMs, (client) => {
    switch (model.id) {
      case "zimage":
        return client.predict(model.apiName, {
          prompt,
          height: size.height,
          width: size.width,
          num_inference_steps: 9,
          seed: 42,
          randomize_seed: true,
        });
      case "qwen":
        return client.predict(model.apiName, {
          prompt,
          seed: 0,
          randomize_seed: true,
          aspect_ratio: aspectRatio,
          guidance_scale: 1,
          num_inference_steps: 4,
        });
      case "qwen-official":
        return client.predict(model.apiName, {
          prompt,
          seed: 0,
          randomize_seed: true,
          aspect_ratio: aspectRatio,
          guidance_scale: 4,
          num_inference_steps: 50,
          prompt_enhance: true,
        });
      case "animagine-xl-4": {
        const animagineSize = ANIMAGINE_SIZE[aspectRatio];
        return client.predict(model.apiName, {
          prompt,
          negative_prompt: ANIMAGINE_NEGATIVE_PROMPT,
          seed: 0,
          custom_width: animagineSize.width,
          custom_height: animagineSize.height,
          guidance_scale: 5,
          num_inference_steps: 28,
          sampler: "Euler a",
          aspect_ratio_selector: animagineSize.label,
          style_selector: "(None)",
          use_upscaler: false,
          upscaler_strength: 0.55,
          upscale_by: 1.5,
          add_quality_tags: true,
        });
      }
      case "krea-2-turbo":
        return client.predict(model.apiName, {
          prompt,
          negative_prompt: "",
          model: "Turbo",
          steps: 8,
          guidance: 0,
          width: boundedSize.width,
          height: boundedSize.height,
          seed: 0,
          randomize: true,
        });
      case "flux-klein-9b-kv":
        return client.predict(model.apiName, {
          prompt,
          input_images: [],
          seed: 0,
          randomize_seed: true,
          width: boundedSize.width,
          height: boundedSize.height,
          num_inference_steps: 4,
          prompt_upsampling: false,
        });
      case "ideogram-4":
        return client.predict(model.apiName, {
          prompt,
          mode: "Turbo · 12 steps",
          upsampler: "Ideogram (remote)",
          width: boundedSize.width,
          height: boundedSize.height,
          seed: 0,
          randomize_seed: true,
        });
      case "qwen-edit-fast":
        return client.predict(model.apiName, {
          image,
          prompt,
          seed: 0,
          randomize_seed: true,
          true_guidance_scale: 4,
          num_inference_steps: 8,
          rewrite_prompt: true,
        });
      case "qwen-edit-official":
        return client.predict(model.apiName, {
          images: image ? [image] : [],
          prompt,
          seed: 0,
          randomize_seed: true,
          true_guidance_scale: 4,
          num_inference_steps: 8,
          height: size.height,
          width: size.width,
          rewrite_prompt: true,
        });
      case "ernie":
        return client.predict(model.apiName, {
          prompt,
          size: "1024x1024",
          seed: -1,
          use_pe: true,
        });
      default: {
        return client.predict(model.apiName, {
          prompt,
          mode_choice: "Distilled (4 steps)",
          seed: 0,
          randomize_seed: true,
          width: boundedSize.width,
          height: boundedSize.height,
          num_inference_steps: 4,
          guidance_scale: 1,
          prompt_upsampling: false,
        });
      }
    }
  });

  const url = extractImageUrl((result as { data?: unknown }).data, model.spaceId);
  if (!url) throw new Error("No image URL returned.");

  return url;
}

async function generateWithFallback(input: {
  model: ModelConfig;
  prompt: string;
  aspectRatio: AspectRatio;
  mode: ImageMode;
  image?: File | null;
}) {
  const compatibleModels =
    input.mode === "image-editor"
      ? MODEL_CONFIGS.filter((model) => model.supportsImageEdit)
      : MODEL_CONFIGS.filter((model) => model.supportsTextToImage);
  const textFallbackModels = TEXT_FALLBACK_MODEL_IDS.map((modelId) =>
    compatibleModels.find((model) => model.id === modelId)
  ).filter((model): model is ModelConfig => Boolean(model));
  const candidates = (
    input.mode === "image-editor"
      ? compatibleModels
      : [input.model, ...textFallbackModels]
  )
    .filter(
      (model, index, models) =>
        models.findIndex((candidate) => candidate.id === model.id) === index
    )
    .slice(0, MAX_GENERATION_ATTEMPTS);

  let lastError: unknown;
  let quotaError: unknown;

  for (const model of candidates) {
    try {
      return {
        imageUrl: await generateWithModel({ ...input, model }),
        model,
      };
    } catch (error) {
      lastError = error;
      const message = getErrorMessage(error);
      if (/NSFW|unsafe|flagged|moderation|safety|policy|violate/i.test(message)) {
        throw error;
      }
      if (/ZeroGPU quota|GPU quota|quota exceeded|exceeded your .*quota/i.test(message)) {
        quotaError = error;
      }
    }
  }

  throw quotaError || lastError || new Error("Image generation failed.");
}

export default function FreeImageGenerator({
  embedded = false,
  onImageToVideo,
}: {
  embedded?: boolean;
  onImageToVideo?: (handoff: ImageToVideoHandoff) => void;
} = {}) {
  const t = useTranslations("generator");
  const { setShowPricingModal } = useAppContext();
  const [imageMode, setImageMode] = useState<ImageMode>("text-to-image");
  const [modelId, setModelId] = useState<ModelId>("zimage");
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>("1:1");
  const [editorImageFile, setEditorImageFile] = useState<File | null>(null);
  const [editorImagePreview, setEditorImagePreview] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [usedModelKey, setUsedModelKey] = useState<string | null>(null);
  const [usedModelId, setUsedModelId] = useState<ModelId | null>(null);
  const [downloadCompletedSignal, setDownloadCompletedSignal] = useState(0);
  const [inlineVideoHandoff, setInlineVideoHandoff] = useState<
    (ImageToVideoHandoff & { requestId: number }) | null
  >(null);

  useEffect(() => {
    setDownloadCompletedSignal(0);
  }, [imageUrl]);
  const [isGenerating, setIsGenerating] = useState(false);
  const isGeneratingRef = useRef(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hfConnected, setHfConnected] = useState(false);

  const model = useMemo(
    () =>
      SELECTABLE_MODEL_CONFIGS.find((item) => item.id === modelId) ||
      SELECTABLE_MODEL_CONFIGS[0],
    [modelId]
  );
  const isEditorMode = imageMode === "image-editor";
  const canGenerate =
    prompt.trim().length > 0 &&
    !isGenerating &&
    (!isEditorMode || Boolean(editorImageFile));

  function handleModeChange(value: string) {
    setImageMode(value as ImageMode);
    setImageUrl(null);
    setError(null);
  }

  function handleEditorImageUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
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

    setEditorImageFile(file);
    if (editorImagePreview) URL.revokeObjectURL(editorImagePreview);
    setEditorImagePreview(URL.createObjectURL(file));
    setImageUrl(null);
    setError(null);
  }

  function handleRemoveEditorImage() {
    setEditorImageFile(null);
    if (editorImagePreview) URL.revokeObjectURL(editorImagePreview);
    setEditorImagePreview(null);
  }

  async function handleGenerate() {
    if (isGeneratingRef.current) return;
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      toast.error(<span>{t("errors.prompt_required")}</span>);
      return;
    }
    if (isEditorMode && !editorImageFile) {
      toast.error(<span>{t("errors.image_required")}</span>);
      return;
    }
    if (trimmedPrompt.length > 900) {
      toast.error(<span>{t("errors.prompt_too_long")}</span>);
      return;
    }

    isGeneratingRef.current = true;
    setIsGenerating(true);
    setImageUrl(null);
    setUsedModelKey(null);
    setUsedModelId(null);
    setError(null);

    try {
      const limitResponse = await fetch("/api/free-image-limit", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...videoBrowserSignalHeaders() },
        body: JSON.stringify({ prompt: trimmedPrompt }),
      });
      const limitResult = (await limitResponse.json().catch(() => null)) as {
        requires_review?: boolean;
        error?: string;
      } | null;

      if (
        limitResponse.status === 429 &&
        limitResult?.error === "daily_limit_exceeded"
      ) {
        const message = t("errors.daily_limit_exceeded");
        setError(message);
        toast.info(<span>{message}</span>);
        setShowPricingModal(true);
        return;
      }

      if (!limitResponse.ok) {
        if (limitResult?.error === "prompt_nsfw_not_supported" || limitResult?.error === "prompt_sexualized_minor_not_supported") {
          throw new Error("NSFW content is not supported for this request");
        }
        throw new Error(limitResult?.error || "limit_check_failed");
      }

      let result: { imageUrl: string; model: ModelConfig };
      if (limitResult?.requires_review) {
        const formData = new FormData();
        formData.set("prompt", trimmedPrompt);
        formData.set("modelId", model.id === "qwen-edit-official" ? "qwen-edit-fast" : model.id);
        formData.set("aspectRatio", aspectRatio);
        formData.set("mode", imageMode);
        if (isEditorMode && editorImageFile) formData.set("image", editorImageFile);
        const reviewed = await generateReviewedFreeImage(formData);
        result = {imageUrl:reviewed.imageUrl,model:MODEL_CONFIGS.find(item=>item.id===reviewed.modelId) || model};
      } else if (hfConnected) {
        const formData = new FormData();
        formData.set("prompt", trimmedPrompt);
        formData.set("modelId", model.id);
        formData.set("aspectRatio", aspectRatio);
        formData.set("mode", imageMode);
        if (isEditorMode && editorImageFile) {
          formData.set("image", editorImageFile);
        }

        const response = await fetch("/api/huggingface/free-image/generate", {
          method: "POST",
          headers: videoBrowserSignalHeaders(),
          body: formData,
        });
        const payload = (await response.json().catch(() => null)) as {
          success?: boolean;
          imageUrl?: string;
          modelId?: ModelId;
          labelKey?: string;
          error?: string;
        } | null;
        if (!response.ok || !payload?.success || !payload.imageUrl) {
          throw new Error(payload?.error || "generation_failed");
        }

        const resolvedModel =
          MODEL_CONFIGS.find((item) => item.id === payload.modelId) ||
          ({ ...model, labelKey: payload.labelKey || model.labelKey } as ModelConfig);
        result = { imageUrl: payload.imageUrl, model: resolvedModel };
      } else {
        result = await generateWithFallback({
          model,
          prompt: trimmedPrompt,
          aspectRatio,
          mode: imageMode,
          image: isEditorMode ? editorImageFile : null,
        });
      }
      setImageUrl(result.imageUrl);
      setUsedModelKey(result.model.labelKey);
      setUsedModelId(result.model.id);
      toast.success(<span>{t("success")}</span>);
    } catch (error) {
      const message = getErrorMessage(error);
      console.error("[free-image-generate]", error);

      let userMessage: string;
      if (message === "hf_connection_expired") {
        setHfConnected(false);
        window.dispatchEvent(new Event("affinitystudio:hf-session-expired"));
        userMessage = t("errors.hf_connection_expired");
      } else if (message === "hf_quota_exhausted") {
        userMessage = t("errors.hf_quota_exhausted");
      } else if (/ZeroGPU quota|GPU quota|quota exceeded|exceeded your .*quota/i.test(message)) {
        userMessage = t("errors.quota");
      } else if (/No GPU was available|queue.*full|too many requests|rate.?limit|busy|overloaded/i.test(message)) {
        userMessage = t("errors.busy");
      } else if (/content_moderation_unavailable|free_review_session_required/.test(message)) {
        userMessage = t("errors.network");
      } else if (/NSFW|unsafe|flagged|moderation|safety|policy|violate/i.test(message)) {
        userMessage = t("errors.nsfw");
      } else if (error instanceof GradioTimeoutError || /timeout|sleeping|cold start/i.test(message)) {
        userMessage = t("errors.timeout");
      } else if (/Failed to fetch|NetworkError|Load failed|AbortError/i.test(message)) {
        userMessage = t("errors.network");
      } else if (/Invalid api|api.*not found|endpoint.*not found|parameter|argument|404|not found/i.test(message)) {
        userMessage = t("errors.model_unavailable");
      } else if (/No image URL returned|FileData|parse|decode|unsupported.*image/i.test(message)) {
        userMessage = t("errors.image_parse");
      } else {
        userMessage = t("errors.generation_failed");
      }
      setError(userMessage);
      toast.error(<span>{userMessage}</span>);
    } finally {
      isGeneratingRef.current = false;
      setIsGenerating(false);
    }
  }

  async function handleDownload() {
    if (!imageUrl || isDownloading) return;

    setIsDownloading(true);
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "affinitystudio-free-ai-image.png";
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      URL.revokeObjectURL(objectUrl);
      document.body.removeChild(link);
      setDownloadCompletedSignal(Date.now());
    } catch {
      setError(t("errors.download_failed"));
    } finally {
      setIsDownloading(false);
    }
  }

  const handleImageToVideo = (handoff: ImageToVideoHandoff) => {
    if (onImageToVideo) {
      onImageToVideo(handoff);
      return;
    }

    setInlineVideoHandoff({ ...handoff, requestId: Date.now() });
    window.requestAnimationFrame(() => {
      document
        .getElementById("free-image-inline-video")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  if (inlineVideoHandoff) {
    return (
      <section
        id="free-image-inline-video"
        className={
          embedded
            ? "relative text-white"
            : "relative overflow-hidden bg-black pb-10 pt-6 text-white md:pb-16 md:pt-10"
        }
      >
        {!embedded ? (
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(16,185,129,0.18),transparent_45%),linear-gradient(180deg,#000000_0%,#06110c_48%,#000000_100%)]" />
        ) : null}
        <div
          className={
            embedded
              ? "relative z-10 mx-auto w-full"
              : "container relative z-10 mx-auto px-4 sm:px-6"
          }
        >
          <div className="mx-auto max-w-[1440px]">
            <div className="mb-3 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setInlineVideoHandoff(null)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.055] px-4 text-sm font-black text-white/75 transition hover:border-emerald-300/30 hover:text-emerald-100"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Free AI Image</span>
              </button>
              <div className="inline-flex min-h-11 items-center rounded-xl bg-emerald-400 px-4 text-sm font-black text-emerald-950">
                <span>AI Video</span>
              </div>
            </div>
            <UploadSection
              key={inlineVideoHandoff.requestId}
              embedded
              hideMediaTabs
              redirectToCreateOnStart={false}
              initialMedia="video"
              initialReferenceUrl={inlineVideoHandoff.imageUrl}
              initialPrompt={inlineVideoHandoff.prompt || ""}
              initialAspectRatio={inlineVideoHandoff.aspectRatio || "9:16"}
              initialVideoMode="image_to_video"
            />
          </div>
        </div>
      </section>
    );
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

          <Card className="relative overflow-hidden border border-white/10 bg-[#0b100e]/95 p-5 text-white shadow-2xl shadow-black/50 backdrop-blur-md md:p-8">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-400 via-lime-300 to-emerald-400" />
            <div className="pointer-events-none absolute -right-24 -top-24 size-56 rounded-full bg-emerald-400/10 blur-3xl" />
            <div className="space-y-8">
              <div className="space-y-6">
                <HuggingFaceQuotaConnection
                  id="free-image-hf-connection"
                  analyticsSurface="free_image"
                  onConnectionChange={setHfConnected}
                />

                <Tabs value={imageMode} onValueChange={handleModeChange}>
                  <TabsList className="grid h-auto min-h-12 w-full grid-cols-2 rounded-xl border border-white/10 bg-black/35 p-1">
                    <TabsTrigger
                      value="text-to-image"
                      className="min-h-10 rounded-lg px-2 text-sm font-bold text-slate-400 data-[state=active]:bg-emerald-500 data-[state=active]:text-white"
                    >
                      <span>{t("tabs.text_to_image")}</span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="image-editor"
                      className="min-h-10 rounded-lg px-2 text-sm font-bold text-slate-400 data-[state=active]:bg-emerald-500 data-[state=active]:text-white"
                    >
                      <span>{t("tabs.ai_image_editor")}</span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                <div className="mx-auto max-w-3xl space-y-6">
                  {isEditorMode ? (
                    <div>
                      <label className="mb-3 block text-sm font-black uppercase tracking-[0.12em] text-emerald-200/65">
                        <span>{t("editor_image_label")}</span>
                      </label>
                      {editorImagePreview ? (
                        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/35">
                          <img
                            src={editorImagePreview}
                            alt="Editor reference"
                            className="max-h-[360px] w-full object-contain"
                          />
                          <button
                            type="button"
                            onClick={handleRemoveEditorImage}
                            className="absolute right-4 top-4 rounded-full border border-white/10 bg-black/70 p-2 text-white shadow-md transition-colors hover:bg-destructive hover:text-destructive-foreground"
                          >
                            <X className="size-4" />
                          </button>
                        </div>
                      ) : (
                        <label className="flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-300/20 bg-emerald-300/[0.06] px-6 text-center transition-colors hover:border-emerald-300/45 hover:bg-emerald-300/[0.1]">
                          <Upload className="mb-5 size-10 text-emerald-300" />
                          <span className="block text-xl font-bold text-white">
                            {t("editor_image_upload_text")}
                          </span>
                          <span className="mt-3 block text-base text-slate-400">
                            {t("image_formats")}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={handleEditorImageUpload}
                          />
                        </label>
                      )}
                    </div>
                  ) : null}

                  <div>
                    <label className="mb-3 block text-sm font-black uppercase tracking-[0.12em] text-emerald-200/65">
                      <span>{t("model_label")}</span>
                    </label>
                    <Select value={modelId} onValueChange={(value: ModelId) => setModelId(value)}>
                      <SelectTrigger className="h-12 rounded-xl border-white/10 bg-black/35 text-white shadow-inner shadow-black/30">
                        <SelectValue placeholder={t("model_placeholder")} />
                      </SelectTrigger>
                      <SelectContent>
                        {SELECTABLE_MODEL_CONFIGS.map((item) => (
                          <SelectItem key={item.id} value={item.id}>
                            <span>{t(`models.${item.labelKey}`)}</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <label className="mb-3 block text-sm font-black uppercase tracking-[0.12em] text-emerald-200/65">
                      <span>{t("prompt_label")}</span>
                    </label>
                    <Textarea
                      value={prompt}
                      onChange={(event) => {
                        setPrompt(event.target.value);
                        setError(null);
                      }}
                      placeholder={
                        isEditorMode
                          ? t("editor_prompt_placeholder")
                          : t("prompt_placeholder")
                      }
                      className="min-h-[180px] resize-y rounded-2xl border-white/10 bg-black/35 p-5 text-base text-white shadow-inner shadow-black/30 placeholder:text-slate-500 focus-visible:ring-emerald-400/30"
                      maxLength={900}
                    />
                    <div className="mt-3 flex items-center justify-between gap-4">
                      <span className="text-sm text-slate-400">
                        {isEditorMode ? t("editor_hint") : t("panel_description")}
                      </span>
                      <span className="shrink-0 text-sm text-slate-500">
                        {prompt.length}/900
                      </span>
                    </div>
                  </div>

                  <div>
                    <label className="mb-3 block text-sm font-black uppercase tracking-[0.12em] text-emerald-200/65">
                      <span>{t("aspect_ratio_label")}</span>
                    </label>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {ASPECT_RATIO_OPTIONS.map((ratio) => (
                        <button
                          key={ratio}
                          type="button"
                          onClick={() => setAspectRatio(ratio)}
                          className={`min-h-14 rounded-2xl border px-3 py-2 text-base font-bold transition ${
                            aspectRatio === ratio
                              ? "border-emerald-300/30 bg-emerald-500 text-white shadow-lg shadow-emerald-950/30"
                              : "border-white/10 bg-white/[0.05] text-slate-300 hover:border-emerald-300/30 hover:bg-emerald-300/10 hover:text-white"
                          }`}
                        >
                          <span>{t(`aspect_ratios.${ratio.replace(":", "_")}`)}</span>
                        </button>
                      ))}
                    </div>
                    {!model.supportsAspectRatio ? (
                      <p className="mt-3 text-sm text-slate-400">
                        <span>{t("fixed_ratio_note")}</span>
                      </p>
                    ) : null}
                  </div>
                </div>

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
                      <Wand2 className="mr-2 size-5 shrink-0" />
                      <span className="min-w-0 break-words">
                        {isEditorMode ? t("editor_button") : t("generate_button")}
                      </span>
                    </>
                  )}
                </Button>

                {isGenerating ? (
                  <div className="py-8 text-center">
                    <Loader2 className="mx-auto mb-4 size-10 animate-spin text-emerald-300" />
                    <p className="font-bold text-white"><span>{t("result_loading_title")}</span></p>
                    <p className="mx-auto mt-2 max-w-xl text-sm text-slate-400">
                      <span>{t("result_loading")}</span>
                    </p>
                    {hfConnected ? (
                      <p className="mt-3 text-xs font-bold text-emerald-300/80">
                        <span>{t("hf.loading_connected")}</span>
                      </p>
                    ) : (
                      <HuggingFaceConnectShortcut
                        connected={false}
                        connectionId="free-image-hf-connection"
                        connectLabel={t("hf.connect_button")}
                        connectedLabel={t("hf.connected_button")}
                        testId="hf-loading-connect-button"
                        className="mx-auto mt-3"
                      />
                    )}
                  </div>
                ) : null}

                {error && !isGenerating ? (
                  <Card className="border-destructive/30 bg-destructive/10 p-4 text-white">
                    <p className="text-sm text-destructive"><span>{error}</span></p>
                    <HuggingFaceFailureConnectionCta
                      connected={hfConnected}
                      connectionId="free-image-hf-connection"
                      summary={t(
                        hfConnected
                          ? "hf.connected_summary"
                          : "hf.failure_connect_prompt",
                      )}
                      connectLabel={t("hf.connect_button")}
                      connectedLabel={t("hf.connected_button")}
                    />
                  </Card>
                ) : null}
              </div>

              {imageUrl && !isGenerating ? (
                <div className="space-y-6 border-t border-white/10 pt-8">
                  <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/50">
                    <Image
                      src={imageUrl}
                      alt={prompt || "Generated AI image"}
                      width={1024}
                      height={1024}
                      unoptimized
                      className="mx-auto max-h-[640px] w-full object-contain"
                    />
                  </div>
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-lg font-bold text-white"><span>{t("result_title")}</span></h3>
                      {usedModelKey ? (
                        <p className="text-sm text-slate-400">
                          <span>{t("model_used", {
                            model: t(`models.${usedModelKey}`),
                          })}</span>
                        </p>
                      ) : null}
                    </div>
                    <ImageResultActions
                      imageUrl={imageUrl}
                      prompt={prompt}
                      aspectRatio={aspectRatio}
                      modelId={usedModelId || modelId}
                      modelLabel={
                        usedModelKey ? t(`models.${usedModelKey}`) : undefined
                      }
                      source="free_image_generator"
                      isDownloading={isDownloading}
                      downloadCompletedSignal={downloadCompletedSignal}
                      onDownload={handleDownload}
                      onRegenerate={handleGenerate}
                      onImageToVideo={handleImageToVideo}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}
