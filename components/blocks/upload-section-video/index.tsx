"use client";
import { useLoginDraft } from "@/lib/login-draft";
import { ResultVideo } from "@/components/generation/result-video";
import { fetchAssetUpload } from "@/lib/asset-upload-fetch";
import { pendingGenerationFetch } from '@/lib/pending-generation';
import { SubmissionRecovery } from '@/components/generation/submission-recovery';
import { videoBrowserSignalHeaders } from '@/lib/video-browser-signal-headers';
import { AnnualUpsellCard } from "@/components/subscription/annual-upsell";

import { getVideoTrialPolicy } from "@/lib/trial-video-policy";

import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  ChevronDown,
  Crown,
  Download,
  Film,
  ImagePlus,
  Loader2,
  Mic,
  MonitorSmartphone,
  Play,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useLocale, useTranslations } from "next-intl";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { VideoCarousel } from "@/components/blocks/video-showcase/video-carousel";
import {
  isSupportedSeedanceReferenceAudioFile,
  seedanceReferenceAudioAccept,
  SEED_FAST_VIDEO_MODEL_ID,
  VIDEO_MODELS,
} from "@/lib/video-model-config";
import { validateKieVideoPrompt } from "@/lib/video-prompt-validation";
import { downloadVideo } from "@/utils/downloadVideo";
import { useAppContext } from "@/contexts/app";
import { getGenerationWaitMs } from "@/lib/regional-delay";
import { runInsufficientCreditsFakeLoading } from "@/lib/insufficient-credits-flow";
import {
  NEW_USER_TRIAL_CREDITS,
  NEW_USER_TRIAL_IMAGE_ALLOWANCE,
} from "@/lib/new-user-trial";
import { useTypewriterPlaceholder } from "@/components/hooks/useTypewriterPlaceholder";
import { uploadVideoImageWithCache } from "@/lib/video-image-upload-client";
import {
  loadVideoGenerationDraft,
  saveVideoGenerationDraft,
} from "@/lib/video-generation-draft-client";
import {
  getTrialVideoBalanceTier,
  TRIAL_VIDEO_DURATION,
  TRIAL_VIDEO_RESOLUTION,
} from "@/lib/trial-video-policy";
import ShareCreation from "@/components/share/share-creation";
import { trackAnalyticsEvent } from "@/lib/analytics";
import {
  VideoPromptOptimizerDialogs,
  VideoPromptOptimizerInline,
  useVideoPromptOptimizer,
} from "@/components/video-prompt-optimizer";
import { hasVideoPromptOptimizerAccess } from "@/lib/video-prompt-optimizer-access";

type VideoMode = "text_to_video" | "image_to_video";
type Result = { preview: string; download: string };
type CreditFallback = "veo" | "image";
const FREE_TRIAL_CREDITS = NEW_USER_TRIAL_CREDITS;
const FREE_TRIAL_IMAGES = NEW_USER_TRIAL_IMAGE_ALLOWANCE;
const MAX_IMAGE_FILE_SIZE = 10 * 1024 * 1024;
const MAX_AUDIO_FILE_SIZE = 15 * 1024 * 1024;
const IMAGE_OPTIMIZATION_THRESHOLD = 2 * 1024 * 1024;
const MAX_UPLOAD_IMAGE_EDGE = 3072;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const uploadSizeBucket = (bytes: number) => {
  if (bytes < 1024 * 1024) return "<1 MB";
  if (bytes < 5 * 1024 * 1024) return "1–5 MB";
  if (bytes < 10 * 1024 * 1024) return "5–10 MB";
  return ">=10 MB";
};

const optimizeReferenceImage = async (file: File) => {
  if (
    file.size < IMAGE_OPTIMIZATION_THRESHOLD ||
    typeof createImageBitmap !== "function"
  ) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      MAX_UPLOAD_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height),
    );
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const optimized = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/webp", 0.9);
    });
    if (!optimized || optimized.size >= file.size) return file;

    return new File([optimized], "reference.webp", {
      type: "image/webp",
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  }
};
const HOME_SAMPLE_VIDEOS = [
  "/video/upload/home/seedance2-video1.mp4",
  "/video/upload/home/seedance2-video2.mp4",
  "/video/upload/home/seedance2-video3.mp4",
];

const isUsableVideoUrl = (value?: string | null) => {
  if (!value) return false;
  try {
    const url = new URL(value, window.location.origin);
    return !/\/api\/kie-video-webhook\/?$/i.test(url.pathname);
  } catch {
    return false;
  }
};

const ratioShape = (ratio: string) => {
  const sizes: Record<string, string> = {
    "16:9": "h-3 w-7",
    "9:16": "h-7 w-3",
    "1:1": "h-5 w-5",
    "4:3": "h-4 w-6",
    "3:4": "h-6 w-4",
    "21:9": "h-2.5 w-8",
    auto: "h-4 w-6 rounded-full",
  };
  return sizes[ratio] || "h-4 w-6";
};

export default function UploadSectionVideo({
  initialMode = "text_to_video",
  initialModelId = SEED_FAST_VIDEO_MODEL_ID,
  initialReferenceUrl,
  initialPrompt = "",
  initialAspectRatio = "16:9",
  honorRouteParams = true,
  appliedPrompt,
  onSwitchToTextToImage,
  compactSettings = false,
  redirectToCreateOnStart = false,
  onGenerationStarted,
  errorMessages,
  creditsLabel,
}: {
  initialMode?: VideoMode;
  initialModelId?: string;
  initialReferenceUrl?: string;
  initialPrompt?: string;
  initialAspectRatio?: string;
  honorRouteParams?: boolean;
  appliedPrompt?: {
    prompt: string;
    requestId: number;
  } | null;
  onSwitchToTextToImage?: () => void;
  compactSettings?: boolean;
  redirectToCreateOnStart?: boolean;
  onGenerationStarted?: () => void;
  errorMessages?: Record<string, string>;
  creditsLabel?: string;
}) {
  const t = useTranslations();
  const videoT = useTranslations("video_generator");
  const fallbackT = useTranslations("video_credit_fallback");
  const paidOnlyT = useTranslations("video_paid_only");
  const uploadT = useTranslations("upload");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const { data: session } = useSession();
  const { user, setUser, setShowSignModal, setShowPricingModal, ensureGuestSession } = useAppContext();
  const submitWithRecovery = (url: string, init: RequestInit) => pendingGenerationFetch(url, init, user?.uuid);
  const searchParams = useSearchParams();
  const requestedModelId = honorRouteParams
    ? searchParams.get("model")
    : null;
  const requestedMode = honorRouteParams ? searchParams.get("mode") : null;
  const routeMode: VideoMode =
    requestedMode === "image_to_video" || requestedMode === "text_to_video"
      ? requestedMode
      : initialMode;
  const resolvedInitialModelId =
    requestedModelId && VIDEO_MODELS.some((item) => item.id === requestedModelId)
      ? requestedModelId
      : VIDEO_MODELS.some((item) => item.id === initialModelId)
        ? initialModelId
        : SEED_FAST_VIDEO_MODEL_ID;
  const resolvedInitialModel =
    VIDEO_MODELS.find((item) => item.id === resolvedInitialModelId) ||
    VIDEO_MODELS[0];
  const preferSeedFastDefault =
    !requestedModelId && resolvedInitialModelId === SEED_FAST_VIDEO_MODEL_ID;
  const errorText = (code: string) => {
    if (code === "single_image_veo_fast_only") return uploadT("single_image_fast_only");
    const normalizedCode = /internal error|try again later|temporar|timeout|unavailable|rate limit/i.test(code)
      ? "generation_provider_temporarily_failed_refunded"
      : code === "success" || code.startsWith("upload.api_errors.")
        ? "generation_provider_failed_refunded"
        : code;
    const pageMessage =
      errorMessages?.[normalizedCode] || errorMessages?.default;
    if (pageMessage) return pageMessage;

    const translationKey = `upload.api_errors.${normalizedCode}`;
    try {
      const translated = t(translationKey);
      return translated === translationKey
        ? t("upload.api_errors.generation_failed_refunded")
        : translated;
    } catch {
      return t("upload.api_errors.generation_failed_refunded");
    }
  };
  const [mode, setMode] = useState<VideoMode>(routeMode);
  const [modelId, setModelId] = useState(resolvedInitialModelId);
  const model = useMemo(() => VIDEO_MODELS.find((item) => item.id === modelId) || VIDEO_MODELS[0], [modelId]);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [referencesExpanded, setReferencesExpanded] = useState(false);
  const [prompt, setPrompt] = useState(initialPrompt);
  const promptPlaceholder = uploadT("prompt_placeholder");
  const animatedPromptPlaceholder = useTypewriterPlaceholder(
    promptPlaceholder,
    { enabled: compactSettings && prompt.length === 0 && !settingsOpen }
  );
  const [images, setImages] = useState<Array<string | null>>(
    initialReferenceUrl ? [initialReferenceUrl] : [],
  );
  const [selectedImageFiles, setSelectedImageFiles] = useState<
    Array<File | undefined>
  >([]);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioName, setAudioName] = useState<string | null>(null);
  const [generateAudio, setGenerateAudio] = useState(false);
  const [fixedLens, setFixedLens] = useState(false);
  const [resolution, setResolution] = useState(
    resolvedInitialModel.defaultResolution || resolvedInitialModel.resolutions[0],
  );
  const [duration, setDuration] = useState(
    resolvedInitialModel.defaultDuration ||
      (resolvedInitialModel.durations.includes("8s")
        ? "8s"
        : resolvedInitialModel.durations[0]),
  );
  const [ratio, setRatio] = useState(
    resolvedInitialModel.aspectRatios.includes(initialAspectRatio)
      ? initialAspectRatio
      : "16:9",
  );
  const [credits, setCredits] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadCompletedSignal, setDownloadCompletedSignal] = useState(0);
  const [progress, setProgress] = useState("");
  const [progressPercent, setProgressPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [successfulGenerationCount, setSuccessfulGenerationCount] = useState(0);
  const [creditFallback, setCreditFallback] = useState<CreditFallback | null>(null);
  const [paidOnlyDialogOpen, setPaidOnlyDialogOpen] = useState(false);
  const [fallbackAvailableCredits, setFallbackAvailableCredits] = useState(0);
  const imageInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const targetImageSlot = useRef<number | null>(null);
  const activeRef = useRef(true);
  const creditRequestIdRef = useRef(0);
  const pollAbortRef = useRef<AbortController | null>(null);
  const fakeLoadingCleanupRef = useRef<null | (() => void)>(null);
  const submissionLockRef = useRef(false);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const hasRestoredDraftRef = useRef(false);
  const skipNextDraftSaveRef = useRef(false);
  const previousInitialModelIdRef = useRef(initialModelId);

  useEffect(() => {
    setDownloadCompletedSignal(0);
  }, [result]);

  const isImage = mode === "image_to_video";
  const isSeedance = model.apiFamily === "kie_jobs_seedance";
  const isVeo = model.apiFamily === "kie_veo31";
  const isVeoFirstLast = isImage && isVeo;
  const maxImages = model.maxImages;
  const imageCount = images.filter((url): url is string => Boolean(url)).length;
  const isSingleVeoImage = isVeoFirstLast && imageCount === 1;
  const effectiveDuration = isSingleVeoImage ? "8s" : duration;
  const hasPaidSeedFastSetting =
    model.id === SEED_FAST_VIDEO_MODEL_ID &&
    (resolution !== TRIAL_VIDEO_RESOLUTION ||
      duration !== TRIAL_VIDEO_DURATION ||
      generateAudio ||
      fixedLens);
  const promptLimit = model.modelType === "veo3_lite" ? 600 : 900;
  const isPaidUser = Boolean(user?.credits?.is_recharged);
  const canUsePromptOptimizer = hasVideoPromptOptimizerAccess(
    user?.credits?.left_credits,
  );
  const promptOptimizer = useVideoPromptOptimizer({
    prompt,
    onApplyPrompt: setPrompt,
    modelType: model.modelType,
    modelId,
    durationSeconds: Number.parseInt(effectiveDuration, 10) || 8,
    generationType:
      isImage && imageCount === 0 ? "text_to_video" : mode,
    hasReferenceImages: imageCount > 0,
    firstAndLastFrames: isVeoFirstLast && imageCount === 2,
    audioEnabled:
      model.id === SEED_FAST_VIDEO_MODEL_ID ? generateAudio : true,
    isAuthenticated: Boolean(session?.user),
    isEligible: canUsePromptOptimizer,
    userType: isPaidUser ? "paid" : "free",
    disabled: busy,
    onLoginRequired: () => setShowSignModal(true),
    t: (key) => uploadT(key),
  });
  const trialPolicy = getVideoTrialPolicy(user?.country_code, isPaidUser);
  const isTrialVideoUser = Boolean(trialPolicy);
  const trialModelId = trialPolicy?.modelId;
  const useSeedFastChain =
    model.id === SEED_FAST_VIDEO_MODEL_ID;
  const aspectRatioOptions = useMemo(
    () =>
      useSeedFastChain
        ? model.aspectRatios.filter((item) => item !== "21:9" && item !== "auto")
        : model.aspectRatios,
    [model, useSeedFastChain],
  );

  useEffect(() => {
    if (!appliedPrompt) return;

    setMode("text_to_video");
    setPrompt(appliedPrompt.prompt.slice(0, promptLimit));
    setError(null);
  }, [appliedPrompt, promptLimit]);

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
      submissionLockRef.current = false;
      pollAbortRef.current?.abort();
      fakeLoadingCleanupRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (hasRestoredDraftRef.current) return;
    hasRestoredDraftRef.current = true;
    const draft = loadVideoGenerationDraft(pathname);
    if (!draft || initialReferenceUrl) return;

    skipNextDraftSaveRef.current = true;
    setMode(draft.mode);
    setPrompt(draft.prompt);
    if (preferSeedFastDefault) {
      setModelId(SEED_FAST_VIDEO_MODEL_ID);
    } else if (VIDEO_MODELS.some((item) => item.id === draft.modelId)) {
      setModelId(draft.modelId);
    }
    setRatio(draft.aspectRatio);
    setResolution(preferSeedFastDefault ? "720p" : draft.resolution);
    setDuration(
      preferSeedFastDefault
        ? resolvedInitialModel.defaultDuration || resolvedInitialModel.durations[0]
        : draft.duration,
    );
    setImages(draft.remoteImageUrls);
    setSelectedImageFiles([]);
    setAudioUrl(draft.remoteAudioUrl);
    setAudioName(draft.audioName);
    setGenerateAudio(draft.generateAudio);
    setFixedLens(draft.fixedLens);
  }, [initialReferenceUrl, pathname, preferSeedFastDefault]);
  useEffect(() => {
    if (
      requestedModelId ||
      previousInitialModelIdRef.current === initialModelId
    ) {
      return;
    }

    previousInitialModelIdRef.current = initialModelId;
    const nextModel = VIDEO_MODELS.find((item) => item.id === initialModelId);
    if (!nextModel) return;

    setModelId(nextModel.id);
    setResolution(
      nextModel.defaultResolution || nextModel.resolutions[0],
    );
    setDuration(
      nextModel.defaultDuration ||
        (nextModel.durations.includes("8s")
          ? "8s"
          : nextModel.durations[0]),
    );
  }, [initialModelId, requestedModelId]);
  // An explicit URL mode is an intentional entry-point choice and must win
  // over a previously saved draft restored during the same mount.
  useEffect(() => setMode(routeMode), [routeMode]);
  useEffect(() => {
    if (!initialReferenceUrl) return;
    setMode("image_to_video");
    setImages([initialReferenceUrl]);
    setSelectedImageFiles([]);
  }, [initialReferenceUrl]);
  useEffect(() => {
    if (
      !isTrialVideoUser &&
      requestedModelId &&
      VIDEO_MODELS.some((item) => item.id === requestedModelId) &&
      requestedModelId !== modelId
    ) {
      setModelId(requestedModelId);
      const requestedModel = VIDEO_MODELS.find((item) => item.id === requestedModelId);
      if (requestedModel) {
        setResolution(requestedModel.defaultResolution || requestedModel.resolutions[0]);
        if (requestedModel.defaultDuration) {
          setDuration(requestedModel.defaultDuration);
        }
      }
    }
  }, [modelId, requestedModelId, isTrialVideoUser]);
  useEffect(() => {
    if (!trialPolicy) return;
    setModelId(trialPolicy.modelId);
    setResolution(trialPolicy.resolution);
    setDuration(trialPolicy.duration);
    setGenerateAudio(false);
    setFixedLens(false);
    setRatio("16:9");
  }, [isTrialVideoUser, trialModelId]);
  useEffect(() => {
    if (mode === "text_to_video") {
      setImages([]);
      setSelectedImageFiles([]);
    }
    setError(null);
    setResult(null);
  }, [mode]);
  useEffect(() => {
    if (!model.resolutions.includes(resolution)) setResolution(model.resolutions[0]);
    if (!model.durations.includes(duration)) setDuration(model.durations.includes("8s") ? "8s" : model.durations[0]);
    if (!aspectRatioOptions.includes(ratio)) setRatio(aspectRatioOptions[0]);
    if (!model.supportsAudioReference) {
      setAudioUrl(null);
      setAudioName(null);
    }
    setImages((all) => {
      if (model.apiFamily === "kie_veo31") {
        return [all[0] || null, all[1] || null];
      }
      return all
        .filter((url): url is string => Boolean(url))
        .slice(0, maxImages);
    });
    setSelectedImageFiles((all) => {
      if (model.apiFamily === "kie_veo31") {
        return [all[0], all[1]];
      }
      return all
        .filter((file): file is File => Boolean(file))
        .slice(0, maxImages);
    });
  }, [model, resolution, duration, ratio, maxImages, aspectRatioOptions]);

  useEffect(() => {
    if (isSingleVeoImage && duration !== "8s") {
      setDuration("8s");
      toast.info(<span>{uploadT("single_image_duration_fixed")}</span>);
    }
  }, [duration, isSingleVeoImage, uploadT]);

  useEffect(() => {
    if (!hasRestoredDraftRef.current) return;
    if (skipNextDraftSaveRef.current) {
      skipNextDraftSaveRef.current = false;
      return;
    }
    saveVideoGenerationDraft(pathname, {
      mode,
      prompt,
      modelId,
      aspectRatio: ratio,
      resolution,
      duration,
      remoteImageUrls: images,
      remoteAudioUrl: audioUrl,
      audioName,
      generateAudio,
      fixedLens,
    });
  }, [
    audioName,
    audioUrl,
    duration,
    fixedLens,
    generateAudio,
    images,
    mode,
    modelId,
    pathname,
    prompt,
    ratio,
    resolution,
  ]);

  useEffect(() => {
    if (!modelMenuOpen) return;

    const closeWhenClickingOutside = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !modelMenuRef.current?.contains(target)) {
        setModelMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setModelMenuOpen(false);
    };

    document.addEventListener("pointerdown", closeWhenClickingOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeWhenClickingOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [modelMenuOpen]);

  useEffect(() => {
    const requestId = ++creditRequestIdRef.current;
    const controller = new AbortController();
    if (trialPolicy && model.id === trialPolicy.modelId && resolution === trialPolicy.resolution && effectiveDuration === trialPolicy.duration) {
      setCredits(trialPolicy.credits);
      return () => controller.abort();
    }
    setCredits(null);
    fetch(`/api/credit-rules?type=video_generation&generation_type=${mode}&model_type=${model.modelType}&resolution=${resolution}&duration=${effectiveDuration}&quality=standard&billing_context=${model.billingContext}`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`credit_rule_${response.status}`);
        return response.json();
      })
      .then((data) => {
        if (requestId !== creditRequestIdRef.current) return;
        const nextCredits = Array.isArray(data) ? data[0]?.credits_consumed ?? null : null;
        console.info("[video:credits] rule resolved", { requestId, model: model.modelType, resolution, duration: effectiveDuration, credits: nextCredits });
        setCredits(nextCredits);
      })
      .catch((cause) => {
        if (controller.signal.aborted || requestId !== creditRequestIdRef.current) return;
        console.warn("[video:credits] rule request failed", { requestId, model: model.modelType, error: cause instanceof Error ? cause.message : String(cause) });
        setCredits(null);
      });
    return () => controller.abort();
  }, [mode, model, resolution, effectiveDuration, trialModelId, isPaidUser]);

  const uploadAsset = async (file: File) => {
    const startedAt = performance.now();
    const context = file.type.startsWith("image/")
      ? "ai_video_reference"
      : "ai_video_audio_reference";
    let status = 0;
    const form = new FormData();
    form.set("file", file);
    form.set("modelType", model.modelType);
    try {
      const response = await fetchAssetUpload("/api/upload-video-asset/", {
        method: "POST",
        body: form,
      });
      status = response.status;
      const data = await response.json();
      if (!response.ok || !data.url) {
        throw new Error(data.error || "upload_failed");
      }
      console.info("[IMAGE_UPLOAD_CLIENT]", {
        context,
        result: "success",
        duration_ms: Math.round(performance.now() - startedAt),
        status,
        size_bytes: file.size,
        size_bucket: uploadSizeBucket(file.size),
        content_type: file.type,
        authenticated: Boolean(user),
      });
      return data.url as string;
    } catch (error) {
      console.info("[IMAGE_UPLOAD_CLIENT]", {
        context,
        result: "failure",
        duration_ms: Math.round(performance.now() - startedAt),
        status,
        size_bytes: file.size,
        size_bucket: uploadSizeBucket(file.size),
        content_type: file.type,
        authenticated: Boolean(user),
        error_code:
          status === 401
            ? "authentication"
            : status === 413
              ? "file_too_large"
              : status >= 500
                ? "server"
                : status > 0
                  ? "validation"
                  : "network",
      });
      throw error;
    }
  };

  const readImagePreview = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === "string"
          ? resolve(reader.result)
          : reject(new Error("preview_failed"));
      reader.onerror = () => reject(reader.error || new Error("preview_failed"));
      reader.readAsDataURL(file);
    });

  const uploadImages = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = [...(event.target.files || [])];
    event.target.value = "";
    if (!chosen.length) return;
    // Capture the requested frame synchronously. Reading the shared ref after
    // the network upload finishes lets later clicks/finalizers overwrite it.
    const selectedSlot = targetImageSlot.current;
    targetImageSlot.current = null;
    const validFiles = chosen.filter((file) => {
      if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        toast.error(<span>{uploadT("upload_image_formats")}</span>);
        return false;
      }
      if (file.size > MAX_IMAGE_FILE_SIZE) {
        toast.error(<span>{uploadT("upload_image_formats")}</span>);
        return false;
      }
      return true;
    });
    const available = Math.max(0, maxImages - imageCount);
    const files = isVeoFirstLast
      ? validFiles.slice(0, 1)
      : validFiles.slice(0, available);
    if (validFiles.length > files.length && !isVeoFirstLast) {
      toast.info(<span>{videoT("seedance_hint", { max: maxImages })}</span>);
    }
    if (!files.length) return;

    try {
      const previews = await Promise.all(files.map(readImagePreview));
      if (compactSettings && mode !== "image_to_video") {
        setMode("image_to_video");
      }
      setImages((all) => {
        if (isVeoFirstLast) {
          const next: Array<string | null> = [all[0] || null, all[1] || null];
          const slot = selectedSlot === 1 ? 1 : 0;
          next[slot] = previews[0];
          return next;
        }
        return [
          ...all.filter((url): url is string => Boolean(url)),
          ...previews,
        ].slice(0, maxImages);
      });
      setSelectedImageFiles((all) => {
        if (isVeoFirstLast) {
          const next = [...all];
          const slot = selectedSlot === 1 ? 1 : 0;
          next[slot] = files[0];
          return next;
        }
        return [
          ...all.filter((file): file is File => Boolean(file)),
          ...files,
        ].slice(0, maxImages);
      });
      console.info("[video:asset] local image selection updated", {
        model: model.modelType,
        mode,
        added: previews.length,
        maxImages,
        firstLastMode: isVeoFirstLast,
      });
    } catch {
      toast.error(<span>{errorText("upload_failed")}</span>);
    }
  };

  const ensureRemoteImageUrls = async () => {
    const imageUrlsBySlot = [...images];
    const filesToUpload = selectedImageFiles
      .map((file, index) => ({ file, index }))
      .filter(
        (entry): entry is { file: File; index: number } =>
          Boolean(entry.file),
      );

    if (filesToUpload.length === 0) return imageUrlsBySlot;

    const uploadResults = await Promise.all(
      filesToUpload.map(async ({ file, index }) => {
        const uploadFile = await optimizeReferenceImage(file);
        return {
          index,
          url: await uploadVideoImageWithCache(
            uploadFile,
            "ai_video_reference",
          ),
        };
      }),
    );

    uploadResults.forEach(({ index, url }) => {
      imageUrlsBySlot[index] = url;
    });
    setImages(imageUrlsBySlot);
    setSelectedImageFiles((current) => {
      const next = [...current];
      uploadResults.forEach(({ index }) => {
        next[index] = undefined;
      });
      return next;
    });
    return imageUrlsBySlot;
  };

  useLoginDraft("video", { mode, modelId, prompt, images, selectedImageFiles, audioUrl, audioName, generateAudio, fixedLens, resolution, duration, ratio }, (draft) => {
    setMode(draft.mode);
    if (VIDEO_MODELS.some((model) => model.id === draft.modelId)) setModelId(draft.modelId);
    setPrompt(draft.prompt);
    setImages(draft.images);
    setSelectedImageFiles(draft.selectedImageFiles);
    setAudioUrl(draft.audioUrl);
    setAudioName(draft.audioName);
    setGenerateAudio(draft.generateAudio);
    setFixedLens(draft.fixedLens);
    setResolution(draft.resolution);
    setDuration(draft.duration);
    setRatio(draft.ratio);
  });

  const saveCurrentDraft = (remoteImageUrls = images) => {
    saveVideoGenerationDraft(pathname, {
      mode,
      prompt,
      modelId,
      aspectRatio: ratio,
      resolution,
      duration,
      remoteImageUrls,
      remoteAudioUrl: audioUrl,
      audioName,
      generateAudio,
      fixedLens,
    });
  };

  const uploadAudio = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_AUDIO_FILE_SIZE) return toast.error(<span>{videoT("audio_hint")}</span>);
    if (!isSupportedSeedanceReferenceAudioFile(file.name, file.type, model.modelType)) return toast.error(<span>{videoT("audio_hint")}</span>);
    try {
      setBusy(true);
      setAudioUrl(await uploadAsset(file));
      setAudioName(file.name);
    } catch {
      toast.error(<span>{videoT("audio_hint")}</span>);
    } finally {
      setBusy(false);
    }
  };

  const chooseImage = (slot: number | null = null) => {
    targetImageSlot.current = slot;
    imageInput.current?.click();
  };

  const chooseCompactReference = (slot: number | null = null) => {
    chooseImage(model.apiFamily === "kie_veo31" ? (slot === 1 ? 1 : 0) : null);
  };

  const removeImage = (slot: number) => {
    setSelectedImageFiles((all) => {
      if (isVeoFirstLast) {
        const next = [...all];
        next[slot] = undefined;
        return next;
      }
      return all.filter((_, index) => index !== slot);
    });
    setImages((all) => {
      if (isVeoFirstLast) {
        const next = [...all];
        next[slot] = null;
        return next;
      }
      return all.filter((_, index) => index !== slot);
    });
  };

  const refreshUser = async () => {
    try {
      const response = await fetch("/api/get-user-info", { method: "POST" });
      const payload = await response.json();
      if (response.ok && payload?.code === 0 && payload.data) setUser(payload.data);
    } catch {
      console.warn("[video:user] credit refresh failed");
    }
  };

  const startInsufficientCreditsFlow = (availableCredits = user?.credits?.left_credits ?? 0) => {
    trackAnalyticsEvent("InsufficientCredits", {
      tool: "video_generator",
      mode,
      model: model.id,
      resolution,
      duration: effectiveDuration,
    });
    fakeLoadingCleanupRef.current?.();
    setBusy(true);
    setProgressPercent(8);
    setError(null);
    fakeLoadingCleanupRef.current = runInsufficientCreditsFakeLoading({
      durationMs: getGenerationWaitMs(user?.generation_country_code, isPaidUser, false),
      setGenerationProgress: setProgress,
      setProgressPercent,
      onComplete: () => {
        submissionLockRef.current = false;
        if (!activeRef.current) return;
        setBusy(false);
        setFallbackAvailableCredits(availableCredits);
        const balanceTier = getTrialVideoBalanceTier(availableCredits, trialPolicy?.credits);
        if (balanceTier === "video") {
          setCreditFallback("veo");
        } else if (balanceTier === "image") {
          setCreditFallback("image");
        } else {
          toast.error(<span>{errorText("insufficient_credits")}</span>);
          setShowPricingModal(true);
        }
      },
    });
  };

  const startPaidOnlyVideoFlow = () => {
    trackAnalyticsEvent("InsufficientCredits", {
      tool: "video_generator",
      mode,
      model: model.id,
      resolution,
      duration: effectiveDuration,
    });
    fakeLoadingCleanupRef.current?.();
    setBusy(true);
    setProgressPercent(8);
    setError(null);
    fakeLoadingCleanupRef.current = runInsufficientCreditsFakeLoading({
      durationMs: getGenerationWaitMs(user?.generation_country_code, isPaidUser, false),
      setGenerationProgress: setProgress,
      setProgressPercent,
      onComplete: () => {
        submissionLockRef.current = false;
        if (!activeRef.current) return;
        setBusy(false);
        setPaidOnlyDialogOpen(true);
      },
    });
  };

  const startImageOnlyCreditsFlow = (
    availableCredits = user?.credits?.left_credits ?? 0,
  ) => {
    trackAnalyticsEvent("InsufficientCredits", {
      tool: "video_generator",
      mode,
      model: model.id,
      resolution,
      duration: effectiveDuration,
    });
    fakeLoadingCleanupRef.current?.();
    setBusy(true);
    setProgressPercent(8);
    setError(null);
    fakeLoadingCleanupRef.current = runInsufficientCreditsFakeLoading({
      durationMs: getGenerationWaitMs(user?.generation_country_code, isPaidUser, false),
      setGenerationProgress: setProgress,
      setProgressPercent,
      onComplete: () => {
        submissionLockRef.current = false;
        if (!activeRef.current) return;
        setBusy(false);
        setFallbackAvailableCredits(availableCredits);
        if (availableCredits >= 10) {
          setCreditFallback("image");
        } else {
          toast.error(<span>{errorText("insufficient_credits")}</span>);
          setShowPricingModal(true);
        }
      },
    });
  };

  const useTrialVideo = () => {
    setCreditFallback(null);
    if (imageCount === 0) setMode("text_to_video");
    setModelId(trialPolicy?.modelId || SEED_FAST_VIDEO_MODEL_ID);
    setResolution(trialPolicy?.resolution || TRIAL_VIDEO_RESOLUTION);
    setDuration(trialPolicy?.duration || TRIAL_VIDEO_DURATION);
    setGenerateAudio(false);
  };

  const useTextToImage = () => {
    setCreditFallback(null);
    setPaidOnlyDialogOpen(false);
    if (onSwitchToTextToImage) {
      onSwitchToTextToImage();
      return;
    }
    router.push("/tools/free-image-generator");
  };

  const upgradeFromFallback = () => {
    setCreditFallback(null);
    setShowPricingModal(true);
  };

  const generate = async () => {
    if (submissionLockRef.current || busy) {
      return toast.info(<span>{progress || videoT("loading_description")}</span>);
    }
    submissionLockRef.current = true;
    if (!session?.user && !user?.uuid) {
      const guestUser = ensureGuestSession
        ? await ensureGuestSession({ claimFree: true })
        : null;
      if (!guestUser?.uuid) {
        saveCurrentDraft();
        setShowSignModal(true);
        toast.error(<span>{errorText("authentication_required")}</span>);
        submissionLockRef.current = false;
        return;
      }
    }
    const promptValidation = validateKieVideoPrompt(prompt, model.modelType);
    if (!promptValidation.valid) {
      submissionLockRef.current = false;
      return toast.error(<span>{errorText(promptValidation.error)}</span>);
    }
    const submissionMode: VideoMode = isImage && imageCount === 0 ? "text_to_video" : mode;
    const submissionIsVeoFirstLast = submissionMode === "image_to_video" && isVeo;
    if (submissionMode !== mode) setMode(submissionMode);
    if (submissionIsVeoFirstLast && imageCount === 1 && model.modelType !== "veo3_fast") {
      submissionLockRef.current = false;
      return toast.error(<span>{uploadT("single_image_fast_only")}</span>);
    }
    if (submissionIsVeoFirstLast && imageCount > 2) {
      submissionLockRef.current = false;
      return toast.error(<span>{errorText("first_last_frames_require_two_images")}</span>);
    }

    setBusy(true);
    setProgress(videoT("loading_title"));
    setProgressPercent(5);
    setError(null);
    setResult(null);
    let keepBusyForPaywall = false;
    let generationId: string | undefined;
    let failureCode = "generation_failed";
    try {
      if (user?.credits && !isPaidUser && !isTrialVideoUser) {
        keepBusyForPaywall = true;
        startPaidOnlyVideoFlow();
        return;
      }
      if (
        !isPaidUser &&
        (!trialPolicy || model.id !== trialPolicy.modelId ||
          resolution !== trialPolicy.resolution ||
          effectiveDuration !== trialPolicy.duration ||
          generateAudio ||
          fixedLens)
      ) {
        keepBusyForPaywall = true;
        startPaidOnlyVideoFlow();
        return;
      }
      if (
        credits !== null &&
        user?.credits &&
        ((isTrialVideoUser &&
          getTrialVideoBalanceTier(user.credits.left_credits, trialPolicy?.credits) !== "video") ||
          user.credits.left_credits < credits)
      ) {
        keepBusyForPaywall = true;
        startInsufficientCreditsFlow();
        return;
      }
      let remoteImageUrls = images;
      if (selectedImageFiles.some(Boolean)) {
        setProgress(videoT("loading_title"));
        setProgressPercent(8);
        try {
          remoteImageUrls = await ensureRemoteImageUrls();
        } catch {
          throw new Error(errorText("upload_failed"));
        }
      }
      trackAnalyticsEvent("GenerationStarted", {
        tool: "video_generator",
        mode: submissionMode,
        model: model.id,
        resolution,
        duration: effectiveDuration,
        output_count: 1,
      });
      const generateEndpoint = useSeedFastChain
        ? "/api/agnes-video/generate/"
        : "/api/generate-video";
      const statusEndpoint = useSeedFastChain
        ? "/api/agnes-video/status/"
        : "/api/generate-video";
      const response = await submitWithRecovery(generateEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...videoBrowserSignalHeaders() },
        body: JSON.stringify({
          mode: submissionMode,
          modelId: model.id,
          modelType: model.modelType,
          billingContext: model.billingContext,
          prompt,
          imageUrls: submissionMode === "image_to_video"
            ? remoteImageUrls
              .filter((url): url is string => Boolean(url))
              .filter(
                (url) =>
                  url.startsWith("https://") || url.startsWith("http://"),
              )
            : [],
          audioUrls: audioUrl ? [audioUrl] : [],
          resolution,
          duration: effectiveDuration,
          aspectRatio: ratio,
          firstAndLastFrames: submissionIsVeoFirstLast && imageCount === 2,
          generateAudio:
            model.id === SEED_FAST_VIDEO_MODEL_ID ? generateAudio : true,
          fixedLens:
            model.id === SEED_FAST_VIDEO_MODEL_ID ? fixedLens : false,
        }),
      });
      const created = await response.json();
      if (created.error === "video_requires_payment") {
        keepBusyForPaywall = true;
        startPaidOnlyVideoFlow();
        return;
      }
      if (created.error === "insufficient_credits") {
        keepBusyForPaywall = true;
        startInsufficientCreditsFlow(typeof created.availableCredits === "number" ? created.availableCredits : undefined);
        return;
      }
      if (created.error === "trial_video_limit_reached") {
        keepBusyForPaywall = true;
        startImageOnlyCreditsFlow(
          typeof created.availableCredits === "number"
            ? created.availableCredits
            : undefined,
        );
        return;
      }
      if (created.error === "video_concurrency_limit") {
        const message = errorText("video_concurrency_limit");
        setError(message);
        setProgressPercent(0);
        toast.error(<span>{message}</span>, {
          action: {
            label: uploadT("api_errors.video_concurrency_limit_action"),
            onClick: () => router.push(`/${locale}/my-videos`),
          },
        });
        return;
      }
      if (!response.ok || !created.success) {
        failureCode =
          typeof created.error === "string"
            ? created.error
            : "generation_failed";
        throw new Error(
          created.error
            ? errorText(created.error)
            : errorText("generation_failed_refunded")
        );
      }

      generationId =
        typeof created.task_id === "string" ? created.task_id : undefined;

      onGenerationStarted?.();

      if (redirectToCreateOnStart && created.task_id) {
        router.push(
          `/create/?media=all&task=${encodeURIComponent(created.task_id)}`,
        );
        return;
      }

      // Keep the same parent task visible while provider retries and the
      // Seed Fast fallback chain runs. 900 × 2s gives desktop and mobile clients up to
      // 30 minutes without exposing or directly polling a provider task ID.
      const maxPollAttempts = 900;
      for (let attempt = 0; attempt < maxPollAttempts; attempt += 1) {
        if (!activeRef.current) return;
        setProgress(videoT("loading_description"));
        setProgressPercent(Math.min(95, attempt < 8 ? 10 + attempt * 2 : attempt < 30 ? 26 + (attempt - 8) * 2 : 72 + Math.floor((attempt - 30) / 5)));
        await new Promise((resolve) => setTimeout(resolve, 2000));
        if (!activeRef.current) return;
        pollAbortRef.current?.abort();
        const controller = new AbortController();
        pollAbortRef.current = controller;
        const timeout = window.setTimeout(() => controller.abort(), 8_000);
        let task: any;
        try {
          const pollResponse = await fetch(`${statusEndpoint}?taskId=${created.task_id}`, { signal: controller.signal });
          task = await pollResponse.json();
        } catch (pollError) {
          console.warn("[video:poll] transient client polling failure", { attempt: attempt + 1, error: pollError instanceof Error ? pollError.message : String(pollError) });
          await new Promise((resolve) => setTimeout(resolve, Math.min(5_000, 500 * (attempt + 1))));
          continue;
        } finally {
          window.clearTimeout(timeout);
        }
        if (task.data?.status === "completed") {
          const outputUrl = isUsableVideoUrl(task.data.output_video_url) ? task.data.output_video_url : null;
          const storedUrl = isUsableVideoUrl(task.data.generated_video_url) ? task.data.generated_video_url : null;
          const preview = outputUrl || storedUrl;
          const download = storedUrl || outputUrl;
          if (!preview || !download) {
            console.warn("[video:poll] completed task has no usable media URL; retrying provider recovery", { taskId: created.task_id, attempt: attempt + 1 });
            continue;
          }
          setResult({ preview, download });
          setProgress("");
          setProgressPercent(100);
          setSuccessfulGenerationCount((count) => count + 1);
          trackAnalyticsEvent("GenerationCompleted", {
            tool: "video_generator",
            mode: submissionMode,
            model: model.id,
            resolution,
            duration: effectiveDuration,
            output_count: 1,
            generation_id: generationId,
          });
          void refreshUser();
          if (!isPaidUser) toast.info(<span>{videoT("upgrade_more")}</span>);
          return;
        }
        if (task.data?.status === "failed") {
          failureCode = "generation_provider_failed";
          console.error("[video:poll] terminal provider failure", { taskId: created.task_id, providerMessage: task.data.error_message });
          throw new Error(errorText(task.data.error_message || "generation_provider_failed_refunded"));
        }
      }
      failureCode = "generation_timeout";
      throw new Error(videoT("loading_tip"));
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : errorText("generation_failed_refunded");
      setError(message);
      setProgressPercent(0);
      trackAnalyticsEvent("GenerationFailed", {
        tool: "video_generator",
        mode: submissionMode,
        model: model.id,
        resolution,
        duration: effectiveDuration,
        output_count: 1,
        generation_id: generationId,
        error_code: failureCode,
      });
      toast.error(<span>{message}</span>);
    } finally {
      if (!keepBusyForPaywall) {
        submissionLockRef.current = false;
        setBusy(false);
        setProgress("");
      }
    }
  };


  const handleDownload = async () => {
    if (!result || downloading) return;
    if (!isPaidUser) {
      toast.info(<span>{videoT("upgrade_download")}</span>);
      setShowPricingModal(true);
      return;
    }
    setDownloading(true);
    const toastId = toast.loading(<span>{videoT("download")}</span>);
    try {
      await downloadVideo(result.download, `affinitystudio-video-${Date.now()}.mp4`);
      toast.success(<span>{uploadT("download_success")}</span>, { id: toastId });
      setDownloadCompletedSignal(Date.now());
    } catch {
      toast.error(<span>{uploadT("download_failed")}</span>, { id: toastId });
    } finally {
      setDownloading(false);
    }
  };

  const buttonBase = "rounded-xl border px-3 py-2.5 text-sm font-semibold transition-all duration-200";
  const selected = "border-emerald-500 bg-emerald-500 text-white shadow-[0_8px_18px_rgba(16,185,129,.2)]";
  const idle = "border-white/10 bg-white/[0.05] text-slate-300 hover:border-emerald-400/40 hover:bg-emerald-400/10";
  const settingsFields = (
    <>
      <div className="home-video-setting-field home-video-setting-field--ratio">
        <p className="home-video-setting-field__label mb-3 text-sm font-bold"><span>{uploadT("aspect_ratio_label")}</span></p>
        <div className="home-video-setting-field__options grid grid-cols-3 gap-2 sm:grid-cols-6">
          {aspectRatioOptions.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setRatio(item)}
              className={`${buttonBase} flex min-h-[68px] flex-col items-center justify-center gap-1.5 ${ratio === item ? selected : idle}`}
            >
              <span className={`rounded-sm ${ratioShape(item)} ${ratio === item ? "bg-white" : "bg-slate-400"}`} />
              <span className="text-[11px]">{item === "auto" ? "Auto" : item}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="home-video-setting-field home-video-setting-field--quality">
        <p className="home-video-setting-field__label mb-3 text-sm font-bold"><span>{videoT("video_quality")}</span></p>
        <div className="home-video-setting-field__options grid grid-cols-2 gap-2 sm:grid-cols-4">
          {model.resolutions.map((item) => {
            const paidOnly =
              Boolean(trialPolicy) &&
              item !== trialPolicy?.resolution;
            return (
              <button
                key={item}
                type="button"
                onClick={() => {
                  if (paidOnly && !isPaidUser) {
                    setPaidOnlyDialogOpen(true);
                    return;
                  }
                  setResolution(item);
                }}
                className={`${buttonBase} h-12 ${resolution === item ? selected : idle}`}
              >
                <span className="inline-flex items-center justify-center gap-1.5">
                  <span>{item === "4K" ? "4K Ultra HD" : item}</span>
                  {paidOnly && <Crown className="h-4 w-4 text-amber-400" />}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="home-video-setting-field home-video-setting-field--duration">
        <div className="home-video-setting-field__header mb-3 flex items-center justify-between">
          <p className="text-sm font-bold"><span>{videoT("video_duration")}</span></p>
          {isSeedance && (
            <span className="text-xs text-slate-500">
              {model.durations[0]} – {model.durations[model.durations.length - 1]}
            </span>
          )}
        </div>
        {isSeedance && model.id !== SEED_FAST_VIDEO_MODEL_ID ? (
          <div className="home-video-setting-field__range rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-4">
            <div className="mb-3 flex items-center justify-between">
              <b className="text-lg text-emerald-400">{duration}</b>
              <span className="text-xs text-slate-500">{videoT("choose_length")}</span>
            </div>
            <input
              type="range"
              min="4"
              max="15"
              step="1"
              value={Number(duration.replace("s", ""))}
              onChange={(event) => setDuration(`${event.target.value}s`)}
              className="h-2 w-full cursor-pointer accent-emerald-500"
            />
          </div>
        ) : (
          <>
            <div className="home-video-setting-field__options grid grid-cols-3 gap-2">
              {model.durations.map((item) => {
                const disabled = isSingleVeoImage && item !== "8s";
                const paidOnly =
                  Boolean(trialPolicy) &&
                  item !== trialPolicy?.duration;
                return (
                  <button
                    key={item}
                    type="button"
                    disabled={disabled}
                    aria-disabled={disabled}
                    title={disabled ? uploadT("single_image_duration_fixed") : undefined}
                    onClick={() => {
                      if (disabled) return;
                      if (paidOnly && !isPaidUser) {
                        setPaidOnlyDialogOpen(true);
                        return;
                      }
                      setDuration(item);
                    }}
                    className={`${buttonBase} h-12 ${effectiveDuration === item ? selected : idle} ${disabled ? "cursor-not-allowed opacity-45" : ""}`}
                  >
                    <span className="inline-flex items-center justify-center gap-1.5">
                      <span>{item}</span>
                      {paidOnly && <Crown className="h-4 w-4 text-amber-400" />}
                    </span>
                  </button>
                );
              })}
            </div>
            {isSingleVeoImage && (
              <p className="mt-2 text-xs text-slate-500">
                <span>{uploadT("single_image_duration_fixed")}</span>
              </p>
            )}
          </>
        )}
      </div>

      {model.id === SEED_FAST_VIDEO_MODEL_ID && (
        <>
          <div className="home-video-setting-field home-video-setting-field--audio">
            <p className="home-video-setting-field__label mb-3 text-sm font-bold">
              <span>{videoT("audio")}</span>
            </p>
            <div className="home-video-setting-field__options grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={!generateAudio}
                onClick={() => setGenerateAudio(false)}
                className={`${buttonBase} h-12 ${!generateAudio ? selected : idle}`}
              >
                <span className="min-w-0 break-words">{videoT("no_audio_free")}</span>
              </button>
              <button
                type="button"
                aria-pressed={generateAudio}
                onClick={() => {
                  if (!isPaidUser) {
                    setPaidOnlyDialogOpen(true);
                    return;
                  }
                  setGenerateAudio(true);
                }}
                className={`${buttonBase} h-12 ${generateAudio ? selected : idle}`}
              >
                <span className="inline-flex min-w-0 items-center justify-center gap-1.5">
                  <span className="min-w-0 break-words">{videoT("generate_audio")}</span>
                  <Crown className="h-4 w-4 text-amber-400" aria-label="Paid members only" />
                </span>
              </button>
            </div>
          </div>

          <div className="home-video-setting-field home-video-setting-field--lens">
            <p className="home-video-setting-field__label mb-3 text-sm font-bold">
              <span>{videoT("lens")}</span>
            </p>
            <div className="home-video-setting-field__options">
              <button
                type="button"
                aria-pressed={fixedLens}
                onClick={() => {
                  if (!fixedLens && !isPaidUser) {
                    setPaidOnlyDialogOpen(true);
                    return;
                  }
                  setFixedLens((enabled) => !enabled);
                }}
                className={`${buttonBase} flex h-12 w-full items-center justify-between ${fixedLens ? selected : idle}`}
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <Film className="h-4 w-4" />
                  <span className="min-w-0 break-words">{videoT("fixed_lens")}</span>
                </span>
                <span className="inline-flex items-center gap-2">
                  <Crown className="h-4 w-4 text-amber-400" aria-label="Paid members only" />
                  {fixedLens && <Check className="h-4 w-4" />}
                </span>
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );

  return (
    <>
    <section data-annual-blocking={busy ? "true" : undefined} className="rounded-[22px] border border-white/10 bg-[#0a0f0d] p-3 text-slate-100 shadow-[0_20px_55px_rgba(0,0,0,.32)] sm:rounded-[28px] sm:p-7 lg:p-8">
      <SubmissionRecovery owner={user?.uuid} kind="video" />
<AnnualUpsellCard placement="hero" />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.12fr)_minmax(300px,.88fr)]">
        <div className="min-w-0 space-y-7">
          <div ref={modelMenuRef} className="relative">
            <p className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-100">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-emerald-400/15 text-emerald-400"><Sparkles className="h-4 w-4" /></span>
              <span>{videoT("ai_model")}</span>
            </p>
            <button type="button" aria-expanded={modelMenuOpen} aria-haspopup="listbox" onClick={() => setModelMenuOpen((open) => !open)} className="flex w-full items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.05] p-3 text-left shadow-sm transition hover:border-emerald-400/40 focus:outline-none focus:ring-2 focus:ring-emerald-400/20">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-500 text-white shadow-sm"><Play className="h-4 w-4 fill-current" /></span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <b>{model.label}</b>
                  {model.id === (trialModelId || SEED_FAST_VIDEO_MODEL_ID) ? (
                    <span className="rounded-full border border-emerald-400/30 bg-emerald-400/15 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-emerald-300">Free</span>
                  ) : (
                    <Crown className="h-4 w-4 text-amber-400" aria-label="Paid members only" />
                  )}
                  {model.supportsAudioReference && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-emerald-700">Audio</span>}
                </span>
              </span>
              <ChevronDown className={`h-5 w-5 shrink-0 text-emerald-600 transition ${modelMenuOpen ? "rotate-180" : ""}`} />
            </button>
            {modelMenuOpen && <div role="listbox" className="absolute inset-x-0 top-[calc(100%+8px)] z-30 max-h-72 overflow-y-auto rounded-2xl border border-white/10 bg-[#101713] p-2 shadow-xl">
              {VIDEO_MODELS.map((item) => {
                const paidOnly = item.id !== (trialModelId || SEED_FAST_VIDEO_MODEL_ID);
                return (
                  <button
                    key={item.id}
                    role="option"
                    aria-selected={item.id === model.id}
                    type="button"
                    onClick={() => {
                      if (paidOnly && !isPaidUser) {
                        setModelMenuOpen(false);
                        setPaidOnlyDialogOpen(true);
                        return;
                      }
                      setModelId(item.id);
                      setResolution(trialPolicy?.modelId === item.id ? trialPolicy.resolution : item.defaultResolution || item.resolutions[0]);
                      setDuration(trialPolicy?.modelId === item.id ? trialPolicy.duration : item.defaultDuration || item.durations[0]);
                      setModelMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl p-3 text-left transition ${item.id === model.id ? "bg-emerald-400/10" : "hover:bg-white/[0.05]"}`}
                  >
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-cyan-500 text-white"><Play className="h-3.5 w-3.5 fill-current" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-sm font-bold">
                        <span>{item.label}</span>
                        {paidOnly ? (
                          <Crown className="h-4 w-4 shrink-0 text-amber-400" aria-label="Paid members only" />
                        ) : (
                          <span className="rounded-full border border-emerald-400/30 bg-emerald-400/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-emerald-300">Free</span>
                        )}
                      </span>
                    </span>
                    {item.id === model.id && <Check className="h-4 w-4 text-emerald-600" />}
                  </button>
                );
              })}
            </div>}
          </div>

          {compactSettings && !isImage && model.maxImages > 0 && (
            <div className="home-video-reference-zone home-video-reference-zone--single">
              <button
                type="button"
                className="home-video-reference-card"
                onClick={() => chooseCompactReference()}
                disabled={busy}
                aria-label={uploadT("upload_image_label")}
              >
                <ImagePlus className="h-6 w-6" />
                <span>Reference</span>
                <small>Optional</small>
              </button>
            </div>
          )}

          {isImage && (
            compactSettings ? (
              isVeoFirstLast ? (
                <div className="home-video-reference-zone home-video-reference-zone--frames">
                  {([0, 1] as const).map((slot) => {
                    const url = images[slot];
                    const label = slot === 0 ? videoT("start_frame") : videoT("end_frame");
                    return (
                      <div key={slot} className="home-video-reference-frame">
                        {url ? (
                          <div
                            className="home-video-reference-thumb group"
                          >
                            <img src={url} alt={label} />
                            <span>{label}</span>
                            <button type="button" aria-label={uploadT("remove_image")} onClick={() => removeImage(slot)}>
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button type="button" className="home-video-reference-card" onClick={() => chooseCompactReference(slot)} disabled={busy}>
                            <ImagePlus className="h-6 w-6" />
                            <span>{label}</span>
                          </button>
                        )}
                        {slot === 0 && <span className="home-video-reference-arrow" aria-hidden="true">→</span>}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div
                  className={`home-video-reference-zone home-video-reference-zone--multi ${imageCount > 0 ? "has-references" : ""} ${imageCount > 1 ? "has-multiple-references" : ""} ${referencesExpanded ? "is-expanded" : ""}`}
                  onPointerEnter={() => {
                    if (imageCount > 1 && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
                      setReferencesExpanded(true);
                    }
                  }}
                  onPointerLeave={() => {
                    if (imageCount > 1 && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
                      setReferencesExpanded(false);
                    }
                  }}
                >
                  {imageCount === 0 ? (
                    <button type="button" className="home-video-reference-card" onClick={() => chooseCompactReference()}>
                      <ImagePlus className="h-6 w-6" />
                      <span>Reference</span>
                      <small>Up to <span translate="no">{maxImages}</span></small>
                    </button>
                  ) : (
                    <>
                      <div
                        className="home-video-reference-stack"
                        role="button"
                        tabIndex={0}
                        aria-expanded={referencesExpanded}
                        onClick={() => {
                          const supportsHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
                          if (imageCount > 1) setReferencesExpanded((expanded) => supportsHover ? true : !expanded);
                        }}
                        onKeyDown={(event) => {
                          if (imageCount > 1 && (event.key === "Enter" || event.key === " ")) {
                            event.preventDefault();
                            setReferencesExpanded((expanded) => !expanded);
                          }
                        }}
                      >
                        {images.map((url, index) => url ? (
                          <div key={`${url}-${index}`} className="home-video-reference-thumb group">
                            <img src={url} alt={`${videoT("reference_images")} ${index + 1}`} />
                            <span translate="no">{index + 1}</span>
                            <button type="button" aria-label={uploadT("remove_image")} onClick={(event) => {
                              event.stopPropagation();
                              removeImage(index);
                            }}>
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : null)}
                      </div>
                      {imageCount < maxImages && (
                        <button type="button" className="home-video-reference-add-card" onClick={() => chooseCompactReference()}>
                          <ImagePlus className="h-5 w-5" />
                        </button>
                      )}
                      <button
                        type="button"
                        className="home-video-reference-total"
                        aria-expanded={referencesExpanded}
                        onClick={() => {
                          const supportsHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
                          if (imageCount > 1) setReferencesExpanded((expanded) => supportsHover ? true : !expanded);
                        }}
                      >
                        <span translate="no">{imageCount}/{maxImages}</span>
                      </button>
                    </>
                  )}
                </div>
              )
            ) : (
              <div>
                <div className="mb-3 flex items-center justify-between"><p className="text-sm font-bold"><span>{isVeoFirstLast ? videoT("start_end_frames") : videoT("reference_images")}</span></p><span className="text-xs text-slate-500">{imageCount}/{maxImages}</span></div>
                {isVeoFirstLast ? (
                  <>
                    <p className="mb-3 text-xs leading-relaxed text-slate-500"><span>{model.modelType === "veo3_fast" ? uploadT("veo_fast_single_hint") : videoT("veo_hint")}</span></p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {([0, 1] as const).map((slot) => {
                        const url = images[slot];
                        const label = slot === 0 ? videoT("start_frame") : videoT("end_frame");
                        return <div key={slot} className="space-y-2"><p className="text-xs font-bold text-slate-600"><span>{label}</span></p>{url ? <div className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-slate-50"><img src={url} className="h-full w-full object-cover" alt={label} /><span className="absolute bottom-2 left-2 rounded-full bg-slate-900/70 px-2 py-1 text-[10px] font-bold text-white">{label}</span><button type="button" aria-label={uploadT("remove_image")} onClick={() => removeImage(slot)} className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-slate-900/75 text-white opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100"><X className="h-4 w-4" /></button></div> : <button type="button" onClick={() => chooseImage(slot)} disabled={busy} className="flex aspect-[4/3] w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-emerald-200 bg-emerald-50/50 text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"><ImagePlus className="h-6 w-6" /><span className="mt-2 text-xs font-semibold">{uploadT("upload_image_label")}</span><span className="mt-1 text-[11px] text-slate-500">JPG, PNG, WEBP · 10MB</span></button>}</div>;
                      })}
                    </div>
                  </>
                ) : (
                  <>
                    <p className="mb-3 text-xs leading-relaxed text-slate-500"><span>{videoT("seedance_hint", { max: maxImages })}</span></p>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {images.map((url, index) => url ? <div key={url} className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-slate-200 bg-slate-50"><img src={url} className="h-full w-full object-cover" alt={`${videoT("reference_images")} ${index + 1}`} /><span className="absolute bottom-2 left-2 rounded-full bg-slate-900/70 px-2 py-1 text-[10px] font-bold text-white">{videoT("reference_images")} {index + 1}</span><button type="button" aria-label={uploadT("remove_image")} onClick={() => removeImage(index)} className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-slate-900/75 text-white opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100"><X className="h-4 w-4" /></button></div> : null)}
                      {imageCount < maxImages && <button type="button" onClick={() => chooseImage()} className="flex aspect-[4/3] flex-col items-center justify-center rounded-xl border-2 border-dashed border-emerald-200 bg-emerald-50/50 text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-50"><ImagePlus className="h-6 w-6" /><span className="mt-2 text-xs font-semibold">{videoT("reference_images")}</span><span className="mt-1 text-[11px] text-slate-500">JPG, PNG, WEBP · 10MB</span></button>}
                    </div>
                  </>
                )}
                <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" multiple={!isVeoFirstLast && maxImages > 1} className="hidden" onChange={uploadImages} />
              </div>
            )
          )}
          {compactSettings && (
            <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" multiple={maxImages > 1} className="hidden" onChange={uploadImages} />
          )}

          <div>
            <div className="mb-3 flex items-center justify-between"><p className="text-sm font-bold"><span>{uploadT("prompt_label")}</span> <span className="font-medium text-rose-500">*</span></p><span className={`text-xs ${prompt.length > promptLimit ? "font-bold text-rose-600" : "text-slate-500"}`}>{prompt.length}/{promptLimit}</span></div>
            <Textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={promptLimit} placeholder={animatedPromptPlaceholder} aria-label={promptPlaceholder} className="min-h-36 resize-none rounded-2xl border-white/10 bg-white/[0.04] p-4 text-base text-slate-100 shadow-inner placeholder:text-slate-500 focus-visible:border-emerald-400 focus-visible:ring-emerald-400/20" />
            <VideoPromptOptimizerInline controller={promptOptimizer} />
          </div>

          {model.supportsAudioReference && (
            compactSettings ? (
              <div className="home-video-audio-upload flex h-[42px] w-full items-center rounded-xl border border-white/10 bg-white/[0.04] px-2.5 lg:w-auto">
                <button
                  type="button"
                  onClick={() => audioInput.current?.click()}
                  disabled={busy}
                  className="home-video-audio-upload__action inline-flex h-full min-w-0 flex-1 items-center gap-2 text-left text-xs font-bold text-emerald-100"
                  aria-label={videoT("choose_audio")}
                  title={audioName || videoT("choose_audio")}
                >
                  <Mic className="h-4 w-4 shrink-0" />
                  <span className="truncate">
                    {audioName || videoT("choose_audio")}
                  </span>
                </button>
                {audioUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setAudioUrl(null);
                      setAudioName(null);
                    }}
                    className="home-video-audio-upload__remove grid size-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white"
                    aria-label={videoT("remove_audio")}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <input
                  ref={audioInput}
                  type="file"
                  accept={seedanceReferenceAudioAccept(model.modelType)}
                  className="hidden"
                  onChange={uploadAudio}
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.06] p-4">
                <div className="flex gap-3"><span className="mt-0.5 text-emerald-600"><Mic className="h-5 w-5" /></span><div className="min-w-0 flex-1"><p className="font-bold"><span>{videoT("optional_audio")}</span></p><p className="mt-1 text-xs leading-relaxed text-slate-500"><span>{videoT(model.modelType === "bytedance/seedance-2" ? "audio_hint_standard" : "audio_hint")}</span></p>{audioUrl ? <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-emerald-100 bg-white px-3 py-2"><span className="truncate text-sm text-slate-700">{audioName}</span><button type="button" onClick={() => { setAudioUrl(null); setAudioName(null); }} className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-4 w-4" /></button></div> : <Button type="button" variant="outline" className="mt-3 border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50" onClick={() => audioInput.current?.click()}><span>{videoT("choose_audio")}</span></Button>}</div></div>
                <input ref={audioInput} type="file" accept={seedanceReferenceAudioAccept(model.modelType)} className="hidden" onChange={uploadAudio} />
              </div>
            )
          )}
          {audioUrl && imageCount > 0 && (
            <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
              <span>{videoT("audio_multimodal_notice")}</span>
            </div>
          )}

          {compactSettings ? (
            <div className="home-video-settings">
              <DropdownMenu modal={false} open={settingsOpen} onOpenChange={setSettingsOpen}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="home-image-creator__settings-trigger home-video-settings-trigger"
                    aria-label={`${ratio}, ${resolution}, ${effectiveDuration}`}
                    disabled={busy}
                  >
                    <span>
                      <MonitorSmartphone className="h-4 w-4" />
                      <span translate="no">{ratio}</span>
                    </span>
                    <i />
                    <span translate="no">{resolution}</span>
                    <i />
                    <span translate="no">{effectiveDuration}</span>
                    {hasPaidSeedFastSetting && <Crown className="h-3.5 w-3.5 text-amber-400" aria-label="Paid members only" />}
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  side="top"
                  sideOffset={10}
                  collisionPadding={12}
                  className="home-image-settings-menu home-video-settings-menu"
                >
                  <div className="sticky top-0 z-10 -mt-1 mb-1 flex justify-end bg-[#0b0d0b]">
                    <button
                      type="button"
                      onClick={() => setSettingsOpen(false)}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-slate-200 hover:bg-white/10"
                    >
                      <X className="size-4" aria-hidden="true" />
                      <span>{t("common.close")}</span>
                    </button>
                  </div>
                  <div className="home-video-settings-menu__fields">
                    {settingsFields}
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : (
            <div className="space-y-6">{settingsFields}</div>
          )}

          <Button onClick={() => promptOptimizer.requestGeneration(() => void generate())} disabled={busy} className="h-14 w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 text-base font-extrabold text-white shadow-[0_12px_24px_rgba(16,185,129,.25)] hover:from-emerald-600 hover:to-teal-600">
            {busy ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Sparkles className="mr-2 h-5 w-5" />}
            <span className="inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5">
              <span>{videoT("generate")}</span>
              {credits !== null && <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" translate="no">·</span>
                <span translate="no">{credits}</span>
                <span>{uploadT("credits_per_gen", { count: credits }).replace(String(credits), "").trim() || creditsLabel || t("pricing.credits")}</span>
              </span>}
            </span>
          </Button>
          {busy && progress && <div className="space-y-2"><div className="h-2 overflow-hidden rounded-full bg-emerald-100"><div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-700" style={{ width: `${progressPercent}%` }} /></div><p className="text-center text-sm font-medium text-emerald-700"><span>{progress}</span></p></div>}
          {error && <div className="flex flex-col items-stretch justify-between gap-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600 sm:flex-row sm:items-center"><span className="min-w-0 break-words">{error}</span><button type="button" onClick={() => promptOptimizer.requestGeneration(() => void generate())} className="min-h-11 shrink-0 self-end font-bold underline underline-offset-2 sm:self-auto"><span>{t("common.try_again")}</span></button></div>}
        </div>

        <aside
          className={`${compactSettings && !busy && !result ? "hidden" : "flex"} home-video-preview min-h-[280px] flex-col rounded-[22px] border border-white/10 bg-[linear-gradient(145deg,#0c1511_0%,#080c0a_100%)] p-4 sm:min-h-[360px] sm:p-5`}
          data-loading={busy && !result ? "true" : "false"}
        >
          <div className="mb-4"><p className="text-sm font-bold text-slate-100"><span>{videoT("preview")}</span></p><p className="mt-1 text-xs text-slate-500"><span>{videoT("preview_description")}</span></p></div>
          <div className="home-video-preview__stage relative flex flex-1 items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black shadow-sm">
            {result ? <div className="w-full space-y-3 p-3"><ResultVideo preview={result.preview} stored={result.download} className="relative z-10 max-h-[70vh] w-full rounded-xl bg-slate-950 object-contain shadow-lg" /><div className="grid grid-cols-2 gap-2"><button type="button" disabled={downloading} onClick={handleDownload} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 text-sm font-bold text-white transition hover:bg-emerald-600 disabled:opacity-60">{downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : downloadCompletedSignal ? <Check className="h-4 w-4" /> : <Download className="h-4 w-4" />}<span>{downloadCompletedSignal ? "Downloaded" : isPaidUser ? videoT("download") : videoT("upgrade_download")}</span></button><ShareCreation mediaType="video" mediaUrl={result.download} previewUrl={result.preview} modelId={model.id} modelLabel={model.label} aspectRatio={ratio} source="home_video_result" downloadCompletedSignal={downloadCompletedSignal} buttonClassName="h-11 w-full" /></div><AnnualUpsellCard placement="result" />{!isPaidUser && successfulGenerationCount > 0 && <button type="button" onClick={() => setShowPricingModal(true)} className="w-full rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm font-bold text-emerald-300 transition hover:bg-emerald-400/15"><span>{videoT("upgrade_more")}</span></button>}</div> : !compactSettings && <div className="w-full space-y-3 p-3"><div><b className="text-sm text-slate-100"><span>{videoT("sample_title")}</span></b><p className="mt-1 text-xs text-slate-500"><span>{videoT("sample_description")}</span></p></div><VideoCarousel videos={HOME_SAMPLE_VIDEOS} /><p className="text-center text-xs text-slate-500"><span>{videoT("sample_tip")}</span></p></div>}
            {busy && progress && !result && <div data-testid="video-generation-loading" className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/90 p-6 text-center backdrop-blur-sm"><span data-testid="video-generation-spinner" className="relative mb-4 grid h-14 w-14 shrink-0 place-items-center rounded-full bg-emerald-400/10"><span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/20" /><Loader2 className="relative h-8 w-8 animate-spin text-emerald-400" /></span><b className="text-base text-white"><span>{videoT("loading_title")}</span></b><p className="mt-2 text-sm text-slate-400"><span>{progress || videoT("loading_description")}</span></p><div className="mt-5 h-2 w-full max-w-xs shrink-0 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-700" style={{ width: `${progressPercent}%` }} /></div><p className="mt-2 text-xs text-slate-500"><span>{videoT("loading_tip")}</span></p></div>}
          </div>
        </aside>
      </div>
    </section>
    <VideoPromptOptimizerDialogs
      controller={promptOptimizer}
      direction={locale.startsWith("ar") ? "rtl" : "ltr"}
    />
    <Dialog open={creditFallback !== null} onOpenChange={(open) => { if (!open) setCreditFallback(null); }}>
      <DialogContent className="w-[calc(100vw-24px)] max-w-[500px] max-h-[calc(100svh-24px)] overflow-y-auto rounded-3xl border-white/10 bg-[#101713] p-5 text-white shadow-2xl sm:p-7">
        <DialogHeader className="items-center text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-100 text-emerald-600">
            {creditFallback === "veo" ? <Film className="h-7 w-7" /> : <ImagePlus className="h-7 w-7" />}
          </span>
          <p className="pt-2 text-xs font-black uppercase tracking-[0.16em] text-emerald-600"><span>{creditFallback === "veo" ? fallbackT("veo_badge") : fallbackT("image_badge")}</span></p>
          <DialogTitle className="text-balance text-2xl font-black leading-tight sm:text-3xl"><span>{creditFallback === "veo" ? fallbackT("veo_title") : fallbackT("image_title")}</span></DialogTitle>
          <DialogDescription className="max-w-md text-pretty text-sm leading-6 text-slate-600 sm:text-base">
            <span>{creditFallback === "veo" ? fallbackT("veo_description", { credits: fallbackAvailableCredits, model: model.label }) : fallbackT("image_description", { credits: fallbackAvailableCredits })}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Button type="button" onClick={creditFallback === "veo" ? useTrialVideo : useTextToImage} className="min-h-12 h-auto w-full whitespace-normal rounded-xl bg-emerald-500 px-4 py-3 text-center font-extrabold leading-snug text-white shadow-lg shadow-emerald-200 hover:bg-emerald-600">
            <span>{creditFallback === "veo" ? fallbackT("veo_primary") : fallbackT("image_primary")}</span>
          </Button>
          <Button type="button" variant="outline" onClick={upgradeFromFallback} className="min-h-12 h-auto w-full whitespace-normal rounded-xl border-emerald-200 bg-white px-4 py-3 text-center font-bold leading-snug text-emerald-700 hover:bg-emerald-50">
            <Crown className="mr-2 h-4 w-4 shrink-0" /><span>{fallbackT("upgrade")}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    <Dialog open={paidOnlyDialogOpen} onOpenChange={setPaidOnlyDialogOpen}>
      <DialogContent className="w-[calc(100vw-24px)] max-h-[calc(100svh-24px)] max-w-[500px] overflow-y-auto rounded-3xl border-white/10 bg-[#101713] p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] text-white shadow-2xl sm:p-7">
        <DialogHeader className="items-center text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-400/15 text-emerald-300">
            <Crown className="h-7 w-7" />
          </span>
          <DialogTitle className="pt-2 text-balance text-2xl font-black leading-tight sm:text-3xl">
            <span>{paidOnlyT("title")}</span>
          </DialogTitle>
          <DialogDescription className="max-w-md text-pretty text-sm leading-6 text-slate-300 sm:text-base">
            <span>{paidOnlyT("description", { credits: FREE_TRIAL_CREDITS, images: FREE_TRIAL_IMAGES })}</span>
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Button
            type="button"
            onClick={() => {
              setPaidOnlyDialogOpen(false);
              setShowPricingModal(true);
            }}
            className="min-h-12 h-auto w-full whitespace-normal rounded-xl bg-emerald-500 px-4 py-3 text-center font-extrabold leading-snug text-white shadow-lg shadow-black/20 hover:bg-emerald-600"
          >
            <Crown className="mr-2 h-4 w-4 shrink-0" />
            <span>{paidOnlyT("upgrade")}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={useTextToImage}
            className="min-h-12 h-auto w-full whitespace-normal rounded-xl border-white/15 bg-white/[0.05] px-4 py-3 text-center font-bold leading-snug text-emerald-200 hover:bg-white/10 hover:text-emerald-100"
          >
            <ImagePlus className="mr-2 h-4 w-4 shrink-0" />
            <span>{paidOnlyT("use_images")}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
