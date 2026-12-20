"use client";
import { useLoginDraft } from "@/lib/login-draft";
import { videoBrowserSignalHeaders } from "@/lib/video-browser-signal-headers";

import { standardImageCreditCost as imageCreditCost } from "@/lib/standard-image-credit-cost";
import { RetryImage } from "@/components/ui/retry-image";
import { pendingGenerationFetch } from '@/lib/pending-generation';
import { SubmissionRecovery } from '@/components/generation/submission-recovery';
import { AnnualUpsellCard } from "@/components/subscription/annual-upsell";

import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
// import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Image as ImageIcon, Sparkles, Loader2, X, Zap, AlertTriangle, RotateCcw, Video, ChevronDown, MonitorSmartphone, Images, Plus, ArrowUp, Minimize2, Clock3, Coins, Check, Wand2, Layers, Upload, SlidersHorizontal, FileCode2 } from "lucide-react";
import ResultBeforeAfter from "@/components/sites/affinity-studio/result-before-after";
import { exportImageUrlAsSvg } from "@/lib/client-svg-export";
import { useRef, useState, useEffect, type CSSProperties } from "react";
import { useScrollAnimation } from "@/components/hooks/useScrollAnimation";
import { useTypewriterPlaceholder } from "@/components/hooks/useTypewriterPlaceholder";
import { toast } from "sonner";
import downloadPhoto from "@/utils/downloadPhoto";
import { useTranslations, useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import dynamic from "next/dynamic";
import { useAppContext } from "@/contexts/app";
import { isSelectedImageModel, selectedImageEndpoints, referenceLimit } from "@/lib/selected-image/catalog";
import { useBatchImageGeneration } from "@/components/blocks/upload-section/batch-image-generation";
import { trackAnalyticsEvent } from "@/lib/analytics";
import {
  APPLY_EXAMPLE_PROMPT_EVENT,
  consumePendingExamplePrompt,
  readExamplePromptDetail,
} from "@/lib/example-prompt";
import type { StockImageClientResult } from "@/types/stock-image";
import { MAX_GENERATION_IMAGE_BYTES, optimizeGenerationImage } from "@/lib/image-upload-client";
import ImageResultActions, {
  type ImageToVideoHandoff,
} from "@/components/image-result-actions";
import {
  ImageStylePicker,
  ImageTemplatePicker,
  getImageStylePromptText,
  type AppliedImageTemplate,
  type ImageStyleId,
} from "@/components/blocks/upload-section/image-creation-aids";

const HomeVideoGenerator = dynamic(
  () => import("@/components/blocks/home-video-generator"),
  { ssr: false },
);

type GenerationFailure = {
  errorCode: string;
  rawMessage?: string;
};

type UploadedImageReference = {
  id: string;
  file: File | null;
  preview: string;
};

export type ImageModelDisplayId =
  | "nano-banana-2"
  | "nano-banana-pro"
  | "nano-banana"
  | "gpt-image-2"
  | "qwen-image"
  | "seedream-5-flash";

export type ImageWorkspaceCopy = {
  reference_label: string;
  up_to_images: string;
  manage_references: string;
  collapse_references: string;
  expand_references: string;
  auto_ratio: string;
  generated_image_alt: string;
};

type ImageModelDisplayOption = {
  id: ImageModelDisplayId;
  nameKey:
    | "upload.model_nano_banana_2"
    | "upload.model_nano_banana_pro"
    | "upload.model_nano_banana"
    | "upload.model_gpt_image_2"
    | "upload.model_qwen_image"
    | "upload.model_seedream_5_flash";
  descriptionKey:
    | "upload.model_nano_banana_2_desc"
    | "upload.model_nano_banana_pro_desc"
    | "upload.model_nano_banana_desc"
    | "upload.model_gpt_image_2_desc"
    | "upload.model_qwen_image_desc"
    | "upload.model_seedream_5_flash_desc";
  badgeKey:
    | "upload.model_tag_new"
    | "upload.model_tag_pro"
    | "upload.model_tag_fast"
    | "upload.model_tag_hot";
  provider: "google" | "openai" | "qwen" | "seedream";
  credits: number;
  seconds?: number;
};

const IMAGE_MODEL_DISPLAY_OPTIONS: ImageModelDisplayOption[] = [
  { id:"qwen-image", nameKey:"upload.model_qwen_image", descriptionKey:"upload.model_qwen_image_desc", badgeKey:"upload.model_tag_fast", provider:"qwen", credits:10 },
  { id:"seedream-5-flash", nameKey:"upload.model_seedream_5_flash", descriptionKey:"upload.model_seedream_5_flash_desc", badgeKey:"upload.model_tag_fast", provider:"seedream", credits:imageCreditCost("seedream-5-flash") },
  {
    id: "nano-banana-2",
    nameKey: "upload.model_nano_banana_2",
    descriptionKey: "upload.model_nano_banana_2_desc",
    badgeKey: "upload.model_tag_new",
    provider: "google",
    credits: 10,
    seconds: 90,
  },
  {
    id: "nano-banana-pro",
    nameKey: "upload.model_nano_banana_pro",
    descriptionKey: "upload.model_nano_banana_pro_desc",
    badgeKey: "upload.model_tag_pro",
    provider: "google",
    credits: 10,
    seconds: 100,
  },
  {
    id: "nano-banana",
    nameKey: "upload.model_nano_banana",
    descriptionKey: "upload.model_nano_banana_desc",
    badgeKey: "upload.model_tag_fast",
    provider: "google",
    credits: 10,
    seconds: 60,
  },
  {
    id: "gpt-image-2",
    nameKey: "upload.model_gpt_image_2",
    descriptionKey: "upload.model_gpt_image_2_desc",
    badgeKey: "upload.model_tag_hot",
    provider: "openai",
    credits: 10,
    seconds: 60,
  },
];

function ImageModelLogo({
  provider,
}: {
  provider: ImageModelDisplayOption["provider"];
}) {
  return (
    <span className="home-image-model-logo" aria-hidden="true">
      {provider === "google" ? (
        <Wand2 className="h-4 w-4 text-[#a7f175]" />
      ) : provider === "openai" ? (
        <Layers className="h-4 w-4 text-[#38bdf8]" />
      ) : provider === "qwen" ? (
        <Sparkles className="h-4 w-4 text-[#a7f175]" />
      ) : (
        <Zap className="h-4 w-4 text-emerald-400" />
      )}
    </span>
  );
}

const OUTPUT_COUNT_OPTIONS = [1, 2, 3, 4] as const;
const ALLOWED_UPLOAD_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);
const ASPECT_RATIO_OPTIONS = [
  { value: "auto", label: "Auto", width: 1, height: 1 },
  { value: "1:1", label: "1:1", width: 1, height: 1 },
  { value: "9:16", label: "9:16", width: 9, height: 16 },
  { value: "16:9", label: "16:9", width: 16, height: 9 },
  { value: "3:4", label: "3:4", width: 3, height: 4 },
  { value: "4:3", label: "4:3", width: 4, height: 3 },
  { value: "3:2", label: "3:2", width: 3, height: 2 },
  { value: "2:3", label: "2:3", width: 2, height: 3 },
  { value: "5:4", label: "5:4", width: 5, height: 4 },
  { value: "4:5", label: "4:5", width: 4, height: 5 },
  { value: "21:9", label: "21:9", width: 21, height: 9 },
] as const;

const AspectRatioIcon = ({
  width,
  height,
  size = 24,
}: {
  width: number;
  height: number;
  size?: number;
}) => {
  const ratio = width / height;
  const iconWidth = ratio >= 1 ? size : size * ratio;
  const iconHeight = ratio >= 1 ? size / ratio : size;

  return (
    <span
      aria-hidden="true"
      className="home-aspect-icon"
      style={{ width: iconWidth, height: iconHeight }}
    />
  );
};

export type StudioWorkflowPreset =
  | "default"
  | "photo-enhancer"
  | "product-studio"
  | "vector-studio";

export type StudioPendingHandoff = {
  id: number;
  imageUrl?: string;
  file?: File;
  prompt?: string;
  replaceExisting?: boolean;
};

const WORKFLOW_SAMPLE_PHOTOS: {
  id: string;
  src: string;
  labelKey: string;
  fallbackLabel: string;
  prompt: string;
}[] = [
  {
    id: "portrait",
    src: "/images/affinity-studio/studio-portrait.webp",
    labelKey: "studioWorkflow.samplePortrait",
    fallbackLabel: "Portrait",
    prompt:
      "Balance shadows with crisp directional studio rim lighting while preserving natural skin texture, clothing details, and authentic camera grain",
  },
  {
    id: "product",
    src: "/images/affinity-studio/studio-product-cutout.webp",
    labelKey: "studioWorkflow.sampleProduct",
    fallbackLabel: "Product",
    prompt:
      "Place the product on a clean warm travertine stone plinth against a calm neutral studio wall with realistic soft contact shadows",
  },
  {
    id: "editorial",
    src: "/images/affinity-studio/studio-macro.webp",
    labelKey: "studioWorkflow.sampleEditorial",
    fallbackLabel: "Detail",
    prompt:
      "Neutralize harsh color cast, sharpen crisp micro-contrast, and recover shadow and highlight detail cleanly without artificial HDR halos",
  },
];

const WORKFLOW_PRESET_ACTIONS: Record<
  StudioWorkflowPreset,
  { id: string; labelKey: string; fallbackLabel: string; prompt: string }[]
> = {
  default: [
    {
      id: "rim_light",
      labelKey: "studioWorkflow.presetRimLight",
      fallbackLabel: "Studio Rim Light",
      prompt:
        "Balance shadows with crisp directional studio rim lighting while preserving natural skin texture and authentic camera grain",
    },
    {
      id: "product_plinth",
      labelKey: "studioWorkflow.presetProductPlinth",
      fallbackLabel: "Product Backdrop",
      prompt:
        "Place the subject cleanly on a warm travertine studio plinth against a calm neutral backdrop with soft natural contact shadows",
    },
    {
      id: "clean_clutter",
      labelKey: "studioWorkflow.presetCleanClutter",
      fallbackLabel: "Erase Clutter",
      prompt:
        "Remove distracting background people, stray cables, and clutter seamlessly while keeping original perspective and daylight shadows intact",
    },
    {
      id: "full_body",
      labelKey: "studioWorkflow.presetFullBody",
      fallbackLabel: "Expand Full-Body",
      prompt:
        "Expand the framing naturally into a realistic full-body portrait matching the subject identity, outfit style, lighting, and floor perspective",
    },
    {
      id: "restore_4k",
      labelKey: "studioWorkflow.presetRestore4k",
      fallbackLabel: "4K Photo Restore",
      prompt:
        "Recover crisp micro-detail, reduce noise and motion blur, balance white balance naturally, and deliver sharp 4K editorial clarity",
    },
  ],
  "photo-enhancer": [
    {
      id: "portrait_clarity",
      labelKey: "studioWorkflow.enhancerPortrait",
      fallbackLabel: "Portrait Clarity",
      prompt:
        "Enhance portrait sharpness, recover natural eye and hair detail, balance skin tones without plastic smoothing, and clean low-light grain",
    },
    {
      id: "deblur",
      labelKey: "studioWorkflow.enhancerDeblur",
      fallbackLabel: "Deblur & Sharpen",
      prompt:
        "Correct camera shake and focus blur, reconstruct crisp edges and fine surface textures naturally with zero artificial ringing halos",
    },
    {
      id: "old_photo",
      labelKey: "studioWorkflow.enhancerRestore",
      fallbackLabel: "Restore Old Photo",
      prompt:
        "Restore faded vintage photo contrast, remove dust scratches and creases, repair worn details naturally while preserving authentic period character",
    },
    {
      id: "low_light",
      labelKey: "studioWorkflow.enhancerLowLight",
      fallbackLabel: "Fix Low Light",
      prompt:
        "Brighten underexposed shadows cleanly, neutralize harsh yellow indoor color cast, and recover crisp highlight detail without noise",
    },
  ],
  "product-studio": [
    {
      id: "pure_white",
      labelKey: "studioWorkflow.productWhite",
      fallbackLabel: "Pure White Studio",
      prompt:
        "Place the product centered on a clean pure white e-commerce seamless sweep with crisp commercial softbox highlights and subtle grounded shadow",
    },
    {
      id: "travertine",
      labelKey: "studioWorkflow.productTravertine",
      fallbackLabel: "Travertine Plinth",
      prompt:
        "Style the product on a warm carved travertine stone plinth with gentle architectural window light and refined luxury editorial shadows",
    },
    {
      id: "wood_daylight",
      labelKey: "studioWorkflow.productWood",
      fallbackLabel: "Natural Wood Daylight",
      prompt:
        "Place the product on a warm natural oak tabletop with dappled morning sunlight, soft botanical shadow play, and crisp product label clarity",
    },
    {
      id: "dark_luxury",
      labelKey: "studioWorkflow.productDark",
      fallbackLabel: "Dark Luxury",
      prompt:
        "Stage the product on matte obsidian slate with dramatic precision rim lighting, glossy reflections, and ultra-clean commercial contrast",
    },
  ],
  "vector-studio": [
    {
      id: "flat_logo",
      labelKey: "studioWorkflow.vectorLogo",
      fallbackLabel: "Flat Brand Logo",
      prompt:
        "Minimal geometric vector brand mark, bold clean silhouette, flat 3-color palette, crisp uniform strokes, centered on pure solid white background, no gradients or shadows",
    },
    {
      id: "iso_icon",
      labelKey: "studioWorkflow.vectorIcon",
      fallbackLabel: "UI App Icon",
      prompt:
        "Clean flat modern vector app icon, sharp geometric construction, vibrant 4-color editorial palette, crisp edges, isolated on solid light background",
    },
    {
      id: "line_emblem",
      labelKey: "studioWorkflow.vectorEmblem",
      fallbackLabel: "Monoline Emblem",
      prompt:
        "Precision monoline vector badge emblem, balanced symmetrical geometry, crisp black ink lines on pure white background, scalable print-ready graphic",
    },
    {
      id: "sticker_badge",
      labelKey: "studioWorkflow.vectorSticker",
      fallbackLabel: "Vector Sticker",
      prompt:
        "Playful flat vector illustration sticker with crisp white die-cut border, bold clean color blocks, minimal shading, centered on solid neutral backdrop",
    },
  ],
};

export default function UploadSection({
  embedded = false,
  redirectToCreateOnStart = true,
  initialMedia = "video",
  initialImageModel = "nano-banana-2",
  initialVideoModelId,
  imageOnly = false,
  hideMediaTabs = false,
  imageWorkspaceCopy,
  videoErrorMessages,
  videoCreditsLabel,
  initialReferenceUrl,
  initialPrompt = "",
  initialAspectRatio = "16:9",
  initialVideoMode = "text_to_video",
  workflowPreset = "default",
  defaultComposerMode,
  pendingHandoff,
  onHandoffConsumed,
  onOpenInPixelLab,
  onImageToVideo,
}: {
  embedded?: boolean;
  redirectToCreateOnStart?: boolean;
  initialMedia?: "video" | "image";
  initialImageModel?: ImageModelDisplayId;
  initialVideoModelId?: string;
  imageOnly?: boolean;
  hideMediaTabs?: boolean;
  imageWorkspaceCopy?: ImageWorkspaceCopy;
  videoErrorMessages?: Record<string, string>;
  videoCreditsLabel?: string;
  initialReferenceUrl?: string;
  initialPrompt?: string;
  initialAspectRatio?: string;
  initialVideoMode?: "text_to_video" | "image_to_video";
  workflowPreset?: StudioWorkflowPreset;
  defaultComposerMode?: "edit" | "create";
  pendingHandoff?: StudioPendingHandoff | null;
  onHandoffConsumed?: (handoffId: number) => void;
  onOpenInPixelLab?: (imageUrl: string) => void;
  onImageToVideo?: (handoff: ImageToVideoHandoff) => void;
} = {}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const { ref, isVisible } = useScrollAnimation();
  const { setShowSignModal, setShowPricingModal, user, ensureGuestSession, refreshUserCredits } = useAppContext();
  const submitWithRecovery = (url: string, init: RequestInit) => pendingGenerationFetch(url, init, user?.uuid);
  const { data: session } = useSession();
  const isPaidUser = Boolean(user?.credits?.is_recharged);
  const resolvedInitialVideoModelId = initialVideoModelId;
  const resolvedInitialMedia = imageOnly ? "image" : initialMedia;
  const initialImageReferences: UploadedImageReference[] =
    resolvedInitialMedia === "image" && initialReferenceUrl
      ? [
          {
            id: "creation-reference",
            file: null,
            preview: initialReferenceUrl,
          },
        ]
      : [];
  const [activeTab, setActiveTab] = useState<"video" | "image">(
    resolvedInitialMedia,
  );
  const [videoHandoff, setVideoHandoff] = useState<
    (ImageToVideoHandoff & { requestId: number }) | null
  >(null);
  const [appliedVideoPrompt, setAppliedVideoPrompt] = useState<{
    prompt: string;
    requestId: number;
  } | null>(null);
  const [imageMode, setImageMode] = useState<"t2i" | "edit">(
    initialImageReferences.length > 0 ? "edit" : "t2i",
  );
  const resolvedDefaultComposerMode: "edit" | "create" =
    defaultComposerMode ?? (workflowPreset === "vector-studio" ? "create" : "edit");
  const [composerMode, setComposerMode] = useState<"edit" | "create">(
    initialImageReferences.length > 0 ? "edit" : resolvedDefaultComposerMode,
  );
  const [lastSubmittedInputPreview, setLastSubmittedInputPreview] = useState<string | null>(null);
  const pendingInputPreviewRef = useRef<string | null>(null);
  const [isExportingSvg, setIsExportingSvg] = useState(false);
  const [isChainingEdit, setIsChainingEdit] = useState(false);
  const [referencesExpanded, setReferencesExpanded] = useState(false);
  const [uploadedImages, setUploadedImages] = useState<
    UploadedImageReference[]
  >(initialImageReferences);
  const uploadedImagesRef = useRef<UploadedImageReference[]>(
    initialImageReferences,
  );
  const pendingImageCountRef = useRef(0);
  const [isPreparingImages, setIsPreparingImages] = useState(false);
  const uploadedImagePreviews = uploadedImages.map((item) => item.preview);
  const [selectedStyle, setSelectedStyle] =
    useState<ImageStyleId>("auto");
  const specialElements = "";
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [downloadCompletedSignal, setDownloadCompletedSignal] = useState(0);
  const [stockImageMatch, setStockImageMatch] =
    useState<StockImageClientResult | null>(null);
  const [generationFailure, setGenerationFailure] = useState<GenerationFailure | null>(null);
  const [generationProgress, setGenerationProgress] = useState<string>("");
  useEffect(() => {
    setDownloadCompletedSignal(0);
  }, [generatedImage]);
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const isGeneratingRef = useRef<boolean>(false);
  const isSubmittingRef = useRef<boolean>(false);
  const activeGenerationIdRef = useRef<string | null>(null);
  
  // 新增状态
  const [prompt, setPrompt] = useState<string>(initialPrompt);
  const lastInjectedStylePromptRef = useRef("");
  const [isFloatingPromptVisible, setIsFloatingPromptVisible] = useState(false);
  const [isFloatingPromptExpanded, setIsFloatingPromptExpanded] =
    useState(false);
  const floatingPromptRef = useRef<HTMLTextAreaElement>(null);
  const promptPlaceholder = t("upload.prompt_placeholder");
  const animatedPromptPlaceholder = useTypewriterPlaceholder(
    promptPlaceholder,
    { enabled: activeTab === "image" && prompt.length === 0 }
  );
  const [imageLoadErrors, setImageLoadErrors] = useState<Set<number>>(new Set());
  const [imageLoadingStates, setImageLoadingStates] = useState<Set<number>>(new Set());
  const [aspectRatio, setAspectRatio] = useState<string>(initialAspectRatio);
  const [selectedImageModelId, setSelectedImageModelId] =
    useState<ImageModelDisplayId>(initialImageModel);
  const selectedImageModel =
    IMAGE_MODEL_DISPLAY_OPTIONS.find(
      (model) => model.id === selectedImageModelId,
    ) ?? IMAGE_MODEL_DISPLAY_OPTIONS[0];

  const explicitModel = isSelectedImageModel(selectedImageModelId);
  const MAX_IMAGES = explicitModel ? referenceLimit(selectedImageModelId) : 8;
  const referenceLabel =
    imageWorkspaceCopy?.reference_label || t("upload.reference_images");
  const upToImages = explicitModel
    ? t("upload.reference_limit", { count: MAX_IMAGES })
    : (imageWorkspaceCopy?.up_to_images || t("upload.max_images")).replace("{count}", String(MAX_IMAGES));
  const manageReferences = (
    imageWorkspaceCopy?.manage_references || t("upload.reference_images")
  ).replace("{count}", String(uploadedImagePreviews.length));
  const collapseReferences =
    imageWorkspaceCopy?.collapse_references || t("upload.reference_images");
  const expandReferences =
    imageWorkspaceCopy?.expand_references || t("upload.reference_images");
  const MAX_PROMPT_LENGTH = 1000;

  useEffect(() => {
    const applyPromptDetail = (detail: {
      media: "image" | "video";
      prompt: string;
    }) => {
      setActiveTab(detail.media);
      if (detail.media === "image") {
        setPrompt(detail.prompt.slice(0, MAX_PROMPT_LENGTH));
        setGenerationFailure(null);
      } else {
        setAppliedVideoPrompt({
          prompt: detail.prompt,
          requestId: Date.now(),
        });
      }
    };
    const applyPrompt = (event: Event) => {
      const detail = readExamplePromptDetail(event);
      if (!detail) return;
      applyPromptDetail(detail);
      consumePendingExamplePrompt();
    };

    window.addEventListener(APPLY_EXAMPLE_PROMPT_EVENT, applyPrompt);
    const pendingPrompt = consumePendingExamplePrompt();
    if (pendingPrompt) applyPromptDetail(pendingPrompt);

    return () =>
      window.removeEventListener(APPLY_EXAMPLE_PROMPT_EVENT, applyPrompt);
  }, []);

  const getUploadApiErrorMessage = (errorKey: string) => {
    if (errorKey === "image_size_invalid") return t("upload.file_size_error");
    if (["invalid_image_data", "image_format_invalid", "image_url_invalid", "image_url_not_allowed", "image_resolution_too_large"].includes(errorKey)) {
      return t("upload.file_type_error");
    }
    if (
      errorKey === "generation_timeout_refunded" ||
      errorKey === "generation_policy_refunded" ||
      errorKey === "generation_image_format_refunded" ||
      errorKey === "generation_failed_refunded"
    ) {
      return t(`upload.failure_preview.messages.${errorKey}`);
    }
    return t.has(`upload.api_errors.${errorKey}`)
      ? t(`upload.api_errors.${errorKey}`)
      : t("upload.generation_failed");
  };

  const getGenerateEndpoint = () => isSelectedImageModel(selectedImageModelId)
    ? selectedImageEndpoints(selectedImageModelId).generate : "/api/generate-image" as const;

  const getTaskStatusEndpoint = () => isSelectedImageModel(selectedImageModelId)
    ? selectedImageEndpoints(selectedImageModelId).status : "/api/image-generation-status" as const;

  const batchGeneration = useBatchImageGeneration({
    generateEndpoint: getGenerateEndpoint(),
    taskStatusEndpoint: getTaskStatusEndpoint(),
    handoffAfterSubmission: redirectToCreateOnStart,
  });
  const {
    outputCount,
    setOutputCount,
    batchItems,
    isBatchBusy,
    startBatch,
    clearBatch,
    renderBatchPreview,
  } = batchGeneration;

  const readImagePreview = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () =>
        reject(reader.error || new Error("file_read_error"));
      reader.onload = () => {
        const preview = reader.result;
        if (typeof preview === "string" && preview.startsWith("data:")) {
          resolve(preview);
          return;
        }
        reject(new Error("invalid_image_data"));
      };
      reader.readAsDataURL(file);
    });

  const appendImageFiles = async (files: File[]) => {
    if (files.length === 0) return;

    const validFiles: File[] = [];
    for (const file of files) {
      if (!ALLOWED_UPLOAD_IMAGE_TYPES.has(file.type)) {
        toast.error(<span>{t("upload.file_type_error")}</span>);
        continue;
      }
      if (!file.size || file.size > MAX_GENERATION_IMAGE_BYTES) {
        toast.error(<span>{t("upload.file_size_error")}</span>);
        continue;
      }
      validFiles.push(file);
    }

    const availableSlots = Math.max(
      0,
      MAX_IMAGES -
        uploadedImagesRef.current.length -
        pendingImageCountRef.current
    );
    const acceptedFiles = validFiles.slice(0, availableSlots);
    if (acceptedFiles.length < validFiles.length) {
      toast.error(<span>{upToImages}</span>);
    }
    if (acceptedFiles.length === 0) return;

    pendingImageCountRef.current += acceptedFiles.length;
    setIsPreparingImages(true);
    setReferencesExpanded(false);

    const previewResults = await Promise.allSettled(
      acceptedFiles.map(async (file) => {
        const optimizedFile = await optimizeGenerationImage(
          file,
          isPaidUser
            ? undefined
            : {
                maxEdge: 512,
                webpQuality: 0.7,
                processSmallFiles: true,
              },
        );
        return {
          id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          file: optimizedFile,
          preview: await readImagePreview(optimizedFile),
        };
      })
    );
    pendingImageCountRef.current = Math.max(
      0,
      pendingImageCountRef.current - acceptedFiles.length
    );
    setIsPreparingImages(pendingImageCountRef.current > 0);

    const successfulReferences = previewResults.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : []
    );
    const failedCount = previewResults.length - successfulReferences.length;
    if (failedCount > 0) {
      toast.error(
        <span>
          {t("upload.file_read_error")}
        </span>
      );
    }
    if (successfulReferences.length === 0) return;

    const remainingSlots = Math.max(
      0,
      MAX_IMAGES - uploadedImagesRef.current.length
    );
    const committedReferences = successfulReferences.slice(0, remainingSlots);
    if (committedReferences.length === 0) return;

    const startIndex = uploadedImagesRef.current.length;
    const nextImages = [
      ...uploadedImagesRef.current,
      ...committedReferences,
    ];
    uploadedImagesRef.current = nextImages;
    setUploadedImages(nextImages);
    setImageLoadingStates((previous) => {
      const next = new Set(previous);
      committedReferences.forEach((_, index) => next.add(startIndex + index));
      return next;
    });
    setImageMode("edit");
    committedReferences.forEach(() =>
      toast.success(<span>{t("upload.upload_success")}</span>)
    );
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    void appendImageFiles(files);
  };

  const handleRemoveUploadedImage = (index: number) => {
    const removed = uploadedImagesRef.current[index];
    if (removed?.preview.startsWith("blob:")) {
      URL.revokeObjectURL(removed.preview);
    }
    const nextImages = uploadedImagesRef.current.filter((_, i) => i !== index);
    uploadedImagesRef.current = nextImages;
    setUploadedImages(nextImages);
    if (nextImages.length === 0) {
      setImageMode("t2i");
    }
    if (nextImages.length < 2) {
      setReferencesExpanded(false);
    }
    // 清除错误和加载状态
    setImageLoadErrors((prev) => {
      const newSet = new Set(prev);
      newSet.delete(index);
      // 更新索引
      const updatedSet = new Set<number>();
      prev.forEach((idx) => {
        if (idx < index) updatedSet.add(idx);
        else if (idx > index) updatedSet.add(idx - 1);
      });
      return updatedSet;
    });
    setImageLoadingStates((prev) => {
      const updatedSet = new Set<number>();
      prev.forEach((idx) => {
        if (idx < index) updatedSet.add(idx);
        else if (idx > index) updatedSet.add(idx - 1);
      });
      return updatedSet;
    });
    // 清除input的值
    const fileInput = document.getElementById(
      'home-image-reference-upload'
    ) as HTMLInputElement;
    if (fileInput) {
      fileInput.value = '';
    }
  };

  const handleImageLoad = (index: number) => {
    setImageLoadingStates((prev) => {
      const newSet = new Set(prev);
      newSet.delete(index);
      return newSet;
    });
    setImageLoadErrors((prev) => {
      const newSet = new Set(prev);
      newSet.delete(index);
      return newSet;
    });
  };

  const handleImageError = (index: number) => {
    setImageLoadingStates((prev) => {
      const newSet = new Set(prev);
      newSet.delete(index);
      return newSet;
    });
    setImageLoadErrors((prev) => new Set([...prev, index]));
    console.error(`Failed to load image at index ${index}`);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.currentTarget.classList.add('border-emerald-400', 'bg-emerald-50');
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.currentTarget.classList.remove('border-emerald-400', 'bg-emerald-50');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.currentTarget.classList.remove('border-emerald-400', 'bg-emerald-50');

    void appendImageFiles(Array.from(e.dataTransfer.files));
  };

  useEffect(() => {
    return () => {
      isGeneratingRef.current = false;
      isSubmittingRef.current = false;
      activeGenerationIdRef.current = null;
    };
  }, []);

  useEffect(() => {
    let animationFrame = 0;

    const updateFloatingPrompt = () => {
      animationFrame = 0;
      const generator = document.getElementById("upload-section");
      if (!generator) return;

      const generatorBounds = generator.getBoundingClientRect();
      const shouldShow =
        generatorBounds.bottom <= Math.max(88, window.innerHeight * 0.1);
      setIsFloatingPromptVisible(shouldShow);

      if (!shouldShow) {
        setIsFloatingPromptExpanded(false);
      }
    };

    const scheduleUpdate = () => {
      if (animationFrame) return;
      animationFrame = window.requestAnimationFrame(updateFloatingPrompt);
    };

    updateFloatingPrompt();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);

    return () => {
      if (animationFrame) {
        window.cancelAnimationFrame(animationFrame);
      }
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, []);

  useEffect(() => {
    if (!isFloatingPromptExpanded) return;

    const focusTimer = window.setTimeout(() => {
      floatingPromptRef.current?.focus();
    }, 180);

    return () => window.clearTimeout(focusTimer);
  }, [isFloatingPromptExpanded]);

  const expandFloatingPrompt = () => {
    setActiveTab("image");
    setIsFloatingPromptExpanded(true);
  };

  const appendVisibleStylePrompt = (source: string, stylePrompt: string) => {
    const base = source.trimEnd();
    if (!stylePrompt) return base.slice(0, MAX_PROMPT_LENGTH);

    const separator = base ? "\n\n" : "";
    const availableBaseLength = Math.max(
      0,
      MAX_PROMPT_LENGTH - separator.length - stylePrompt.length,
    );
    const fittedBase = base.slice(0, availableBaseLength).trimEnd();
    return `${fittedBase}${fittedBase ? separator : ""}${stylePrompt}`;
  };

  const handleImageStyleChange = (style: ImageStyleId) => {
    const previousStylePrompt = lastInjectedStylePromptRef.current;
    const nextStylePrompt = getImageStylePromptText(style);

    setPrompt((currentPrompt) => {
      let basePrompt = currentPrompt;
      if (previousStylePrompt) {
        if (basePrompt === previousStylePrompt) {
          basePrompt = "";
        } else {
          const previousBlock = `\n\n${previousStylePrompt}`;
          if (basePrompt.endsWith(previousBlock)) {
            basePrompt = basePrompt.slice(0, -previousBlock.length);
          }
        }
      }
      return appendVisibleStylePrompt(basePrompt, nextStylePrompt);
    });

    lastInjectedStylePromptRef.current = nextStylePrompt;
    setSelectedStyle(style);
  };

  const handleApplyImageTemplate = (template: AppliedImageTemplate) => {
    const stylePrompt = getImageStylePromptText(selectedStyle);
    lastInjectedStylePromptRef.current = stylePrompt;
    setPrompt(appendVisibleStylePrompt(template.prompt, stylePrompt));
    setAspectRatio(selectedImageModelId === "qwen-image" && !["auto", "1:1", "16:9", "9:16", "4:3", "3:4"].includes(template.aspectRatio) ? "1:1" : template.aspectRatio);
    setGenerationFailure(null);

    if (template.referenceRequired && uploadedImagePreviews.length === 0) {
      window.setTimeout(() => {
        document.getElementById("home-image-reference-upload")?.click();
      }, 180);
    }
  };

  useLoginDraft("image", { activeTab, imageMode, prompt, uploadedImages, selectedStyle, aspectRatio, selectedImageModelId, outputCount }, (draft) => {
    uploadedImagesRef.current = draft.uploadedImages;
    setActiveTab(draft.activeTab);
    setImageMode(draft.imageMode);
    setPrompt(draft.prompt);
    setUploadedImages(draft.uploadedImages);
    setSelectedStyle(draft.selectedStyle);
    setAspectRatio(draft.aspectRatio);
    setSelectedImageModelId(draft.selectedImageModelId);
    setOutputCount(draft.outputCount);
  });

  const appendImageFilesRef = useRef(appendImageFiles);
  appendImageFilesRef.current = appendImageFiles;
  const isLoadingSampleRef = useRef(false);

  const clearExistingUploadedImages = () => {
    for (const item of uploadedImagesRef.current) {
      if (item.preview.startsWith("blob:")) {
        URL.revokeObjectURL(item.preview);
      }
    }
    uploadedImagesRef.current = [];
    setUploadedImages([]);
    setImageMode("t2i");
  };

  const loadSampleOrHandoff = async (
    detail: {
      imageUrl?: string;
      file?: File;
      prompt?: string;
      replaceExisting?: boolean;
    },
    isCancelled?: () => boolean,
  ): Promise<boolean> => {
    if (isCancelled?.()) return false;
    const hasImageInput =
      detail.file instanceof File ||
      (typeof detail.imageUrl === "string" && detail.imageUrl.length > 0);
    if (hasImageInput && isLoadingSampleRef.current) {
      return false;
    }

    const canAttach =
      detail.replaceExisting ||
      (uploadedImagesRef.current.length === 0 && pendingImageCountRef.current === 0);

    let attached = !hasImageInput;

    if (detail.file instanceof File && canAttach) {
      isLoadingSampleRef.current = true;
      try {
        if (detail.replaceExisting && uploadedImagesRef.current.length > 0) {
          clearExistingUploadedImages();
        }
        await appendImageFilesRef.current([detail.file]);
        attached = uploadedImagesRef.current.length > 0;
      } finally {
        isLoadingSampleRef.current = false;
      }
    } else if (typeof detail.imageUrl === "string" && detail.imageUrl.length > 0 && canAttach) {
      const isSafeLocalSource =
        (detail.imageUrl.startsWith("/") && !detail.imageUrl.startsWith("//")) ||
        detail.imageUrl.startsWith("data:image/");
      if (!isSafeLocalSource) {
        return false;
      }
      isLoadingSampleRef.current = true;
      try {
        const resp = await fetch(detail.imageUrl);
        if (isCancelled?.() || !resp.ok) return false;
        const blob = await resp.blob();
        if (
          isCancelled?.() ||
          (!detail.replaceExisting &&
            (uploadedImagesRef.current.length > 0 || pendingImageCountRef.current > 0))
        ) {
          return false;
        }
        if (detail.replaceExisting && uploadedImagesRef.current.length > 0) {
          clearExistingUploadedImages();
        }
        const mime = ALLOWED_UPLOAD_IMAGE_TYPES.has(blob.type)
          ? blob.type
          : "image/webp";
        const file = new File([blob], "studio-photo.webp", { type: mime });
        await appendImageFilesRef.current([file]);
        attached = uploadedImagesRef.current.length > 0;
      } catch {
        return false;
      } finally {
        isLoadingSampleRef.current = false;
      }
    }

    if (isCancelled?.()) return false;
    if (!attached) return false;

    if (typeof detail.prompt === "string" && detail.prompt.trim()) {
      setPrompt(detail.prompt.trim());
    }
    setComposerMode("edit");

    const promptEl = document.querySelector<HTMLTextAreaElement>(
      "textarea.home-image-creator__prompt",
    );
    promptEl?.focus({ preventScroll: true });
    return true;
  };

  const loadSampleOrHandoffRef = useRef(loadSampleOrHandoff);
  loadSampleOrHandoffRef.current = loadSampleOrHandoff;
  const onHandoffConsumedRef = useRef(onHandoffConsumed);
  onHandoffConsumedRef.current = onHandoffConsumed;
  const consumedHandoffIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!pendingHandoff || consumedHandoffIdRef.current === pendingHandoff.id) {
      return;
    }
    let cancelled = false;
    let completed = false;
    const handoffId = pendingHandoff.id;
    consumedHandoffIdRef.current = handoffId;
    void loadSampleOrHandoffRef.current(pendingHandoff, () => cancelled)
      .then(() => {
        if (!cancelled) {
          completed = true;
          onHandoffConsumedRef.current?.(handoffId);
        }
      });
    return () => {
      cancelled = true;
      if (!completed && consumedHandoffIdRef.current === handoffId) {
        consumedHandoffIdRef.current = null;
      }
    };
  }, [pendingHandoff]);

  useEffect(() => {
    let cancelled = false;
    const onLoadSamplePhoto = async (event: Event) => {
      const detail = (
        event as CustomEvent<{
          imageUrl?: string;
          file?: File;
          prompt?: string;
          replaceExisting?: boolean;
        }>
      ).detail;
      if (!detail || cancelled) return;
      await loadSampleOrHandoffRef.current(detail, () => cancelled);
    };
    window.addEventListener("affinity:load-sample-photo", onLoadSamplePhoto);
    return () => {
      cancelled = true;
      window.removeEventListener(
        "affinity:load-sample-photo",
        onLoadSamplePhoto,
      );
    };
  }, []);

  const handleChainEditResult = async () => {
    if (!generatedImage || isChainingEdit) return;
    setIsChainingEdit(true);
    try {
      const isDirectSafe =
        (generatedImage.startsWith("/") && !generatedImage.startsWith("//")) ||
        generatedImage.startsWith("data:image/");
      const proxyUrl = isDirectSafe
        ? generatedImage
        : `/api/image-preview?url=${encodeURIComponent(generatedImage)}`;
      const loaded = await loadSampleOrHandoffRef.current({
        imageUrl: proxyUrl,
        replaceExisting: true,
      });
      if (!loaded) {
        toast.error(<span>{t("upload.download_failed")}</span>);
        return;
      }
      trackAnalyticsEvent("ResultChainEditClicked", {
        workflow: workflowPreset,
      });
      toast.success(
        <span>
          {t("studioWorkflow.chainReadyToast", {
            defaultMessage: "Loaded result into editor — describe your next edit",
          })}
        </span>,
      );
    } finally {
      setIsChainingEdit(false);
    }
  };

  const handleExportVectorSvg = async () => {
    if (!generatedImage || isExportingSvg) return;
    if (!isPaidUser) {
      trackAnalyticsEvent("VectorSvgUpgradeClicked", {
        workflow: workflowPreset,
      });
      setShowPricingModal(true);
      return;
    }
    setIsExportingSvg(true);
    try {
      await exportImageUrlAsSvg(generatedImage);
      trackAnalyticsEvent("VectorSvgExported", {
        workflow: workflowPreset,
      });
      toast.success(
        <span>
          {t("studioWorkflow.svgExportSuccess", {
            defaultMessage: "True SVG vector exported",
          })}
        </span>,
      );
    } catch {
      toast.error(<span>{t("upload.download_failed")}</span>);
    } finally {
      setIsExportingSvg(false);
    }
  };

  const handleGenerateDesign = async () => {
    if (isSubmittingRef.current) return;
    const isZeroCreditUnrechargedGuest =
      !session?.user &&
      Boolean(user?.uuid) &&
      !user?.credits?.is_recharged &&
      (user?.credits?.left_credits ?? 0) <= 0;

    if (!session?.user && !user?.uuid) {
      const guestUser = ensureGuestSession
        ? await ensureGuestSession({ claimFree: true })
        : null;
      if (!guestUser?.uuid) {
        setShowSignModal(true);
        toast.error(<span>{t("upload.login_required")}</span>);
        return;
      }
    } else if (isZeroCreditUnrechargedGuest && ensureGuestSession) {
      await ensureGuestSession({ claimFree: true }).catch(() => null);
    }

    if (!prompt.trim()) {
      toast.error(<span>{t("upload.enter_prompt_error")}</span>);
      return;
    }

    const trimmedPrompt = prompt.trim();
    // The interaction layer selects the same explicit business modes that the
    // original tabs used. Uploading a reference selects edit; removing the last
    // reference returns to text-to-image.
    const isEditMode = imageMode === "edit";

    if (trimmedPrompt.length > MAX_PROMPT_LENGTH) {
      toast.error(<span>{t("upload.api_errors.prompt_too_long_for_image_model")}</span>);
      return;
    }

    if (isEditMode && uploadedImagePreviews.length === 0) {
      toast.error(<span>{t("upload.api_errors.edit_image_required")}</span>);
      return;
    }

    if (uploadedImagePreviews.length > MAX_IMAGES) {
      toast.error(<span>{t("upload.api_errors.too_many_images")}</span>);
      return;
    }

    pendingInputPreviewRef.current =
      isEditMode && uploadedImagePreviews[0] ? uploadedImagePreviews[0] : null;

    isSubmittingRef.current = true;
    setStockImageMatch(null);
    trackAnalyticsEvent("GenerationStarted", {
      tool: "image_generator",
      mode: isEditMode ? "image_to_image" : "text_to_image",
      model: selectedImageModelId,
      output_count: outputCount,
    });
    setIsGenerating(true);
    isGeneratingRef.current = true;
    activeGenerationIdRef.current = null;
    clearGenerationFailure();
    setProgressPercent(0);
    setGenerationProgress(t("upload.progress_start"));
    
    let pollingOwnsLock = false;
    try {
      const imageUrls = isEditMode
        ? uploadedImagesRef.current.map(({ preview }) => preview)
        : [];

      // 构建请求数据
      // 智能模式判断逻辑：
      // 1. Text-to-Image Mode tab → 使用 nano-banana 接口（文案生成图片）
      // 2. Edit Images with Chat tab → 智能判断：
      //    - 有图片 + 有提示词 → 使用 nano-banana-edit 接口（图片编辑）
      //    - 无图片 + 有提示词 → 使用 nano-banana 接口（文案生成图片）
      const mode = isEditMode ? "edit" : "t2i";
      const complexImagePrompt =
        trimmedPrompt.length >= 320 ||
        trimmedPrompt.split(/\r?\n/).filter((line) => line.trim()).length >= 4;

      const requestData: any = {
        prompt: prompt,
        elements: specialElements,
        mode: mode,  // ✅ 动态决定模式
        model: selectedImageModelId,
        aspect_ratio: aspectRatio,
      };

      // 如果有上传图片，则添加到请求数据中
      if (imageUrls.length > 0) {
        requestData.imageUrls = imageUrls;
      }

      if (outputCount > 1) {
        setGeneratedImage(null);
        const batchSummary = await startBatch(requestData);
        const firstTaskId = batchSummary.taskIds?.[0];
        if (batchSummary.errors.includes("insufficient_credits")) {
          trackAnalyticsEvent("InsufficientCredits", {
            tool: "image_generator",
            mode,
            model: selectedImageModelId,
            output_count: outputCount,
          });
        } else {
          if (!batchSummary.handedOff && batchSummary.completed > 0) {
            trackAnalyticsEvent("GenerationCompleted", {
              tool: "image_generator",
              mode,
              model: selectedImageModelId,
              output_count: outputCount,
              completed_count: batchSummary.completed,
              generation_id: firstTaskId,
            });
          }
          if (batchSummary.failed > 0) {
            trackAnalyticsEvent("GenerationFailed", {
              tool: "image_generator",
              mode,
              model: selectedImageModelId,
              output_count: outputCount,
              generation_id: firstTaskId,
              error_code: batchSummary.errors[0] || "generation_failed",
            });
          }
        }
        setIsGenerating(false);
        isGeneratingRef.current = false;
        isSubmittingRef.current = false;
        setProgressPercent(100);
        setGenerationProgress("");
        if (
          redirectToCreateOnStart &&
          (batchSummary.handedOff || batchSummary.completed > 0)
        ) {
          const taskQuery = firstTaskId
            ? `&task=${encodeURIComponent(firstTaskId)}`
            : "";
          router.push(`/create/?media=all${taskQuery}`);
        } else if (!redirectToCreateOnStart) {
          router.refresh();
        }
        return;
      }

      // A new single-image request reclaims the preview from any older batch.
      clearBatch();

      // 设置初始进度提示
      setProgressPercent(5);
      setGenerationProgress(t("upload.progress_creating"));

      if (
        process.env.NEXT_PUBLIC_STOCK_IMAGE_FALLBACK_ENABLED === "true" &&
        !explicitModel &&
        !isPaidUser &&
        mode === "t2i" &&
        !complexImagePrompt
      ) {
        try {
          const stockClientRequestId =
            typeof crypto.randomUUID === "function"
              ? crypto.randomUUID()
              : `${Date.now()}_${Math.random().toString(36).slice(2)}`;
          const stockResponse = await fetch("/api/stock-image-match", {
            method: "POST",
            headers: {
              "Content-Type": "application/json", ...videoBrowserSignalHeaders(),
            },
            body: JSON.stringify({
              prompt: trimmedPrompt,
              mode,
              aspect_ratio: aspectRatio,
              client_request_id: stockClientRequestId,
            }),
            signal: AbortSignal.timeout(9_500),
          });
          const stockResult = (await stockResponse.json()) as {
            success?: boolean;
            matched?: boolean;
            data?: StockImageClientResult;
          };

          if (stockResult.success && stockResult.matched && stockResult.data) {
            setLastSubmittedInputPreview(pendingInputPreviewRef.current);
            setGeneratedImage(stockResult.data.image_url);
            setStockImageMatch(stockResult.data);
            setProgressPercent(100);
            setGenerationProgress("");
            trackAnalyticsEvent("GenerationCompleted", {
              tool: "image_generator",
              mode,
              model: selectedImageModelId,
              output_count: 1,
              delivery_type: "stock_image",
              stock_provider: stockResult.data.provider,
            });
            trackAnalyticsEvent("StockImageMatched", {
              provider: stockResult.data.provider,
              aspect_ratio: aspectRatio,
            });
            toast.success(<span>{t("upload.stock_image_match_success")}</span>);
            return;
          }
        } catch (error) {
          // Stock matching is an optional cost-saving layer. A provider or
          // network failure must fall through to the existing AI generator.
          console.warn("Stock image fallback unavailable:", error);
        }
      }

      // Call the generation API with delay
      const response = await submitWithRecovery(getGenerateEndpoint(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...requestData,
          client_request_id:
            typeof crypto.randomUUID === "function"
              ? crypto.randomUUID()
              : undefined,
        }),
      });

      const result = await response.json();

      if (result.success) {
        // 异步任务：开始轮询状态
        if (result.generation_id) {
          if (redirectToCreateOnStart) {
            router.push(
              `/create/?media=all&task=${encodeURIComponent(result.generation_id)}`,
            );
            return;
          }
          pollingOwnsLock = true;
          router.refresh();
          pollTaskStatus(result.generation_id);
        }
      } else {
        // 处理API错误代码，使用多语言翻译与引导
        const errorKey = result.error || "generation_failed";
        if (errorKey === "insufficient_credits") {
          trackAnalyticsEvent("InsufficientCredits", {
            tool: "image_generator",
            mode,
            model: selectedImageModelId,
            output_count: outputCount,
          });
          // 根据环境变量决定使用弹窗还是跳转
          const usePricingModal = process.env.NEXT_PUBLIC_USE_PRICING_MODAL === 'true';
          
          if (usePricingModal) {
            // 方案A：直接弹出定价弹窗（弹窗顶栏已展示 paywall_title，不再叠盖红 Toast）
            toast.dismiss();
            setShowPricingModal(true);
          } else {
            // 方案B：跳转到定价页面（原方案）
            toast.error(<span>{t("upload.paywall_title")}</span>);
            setTimeout(() => {
              window.location.href = `/${locale}/pricing?from=insufficient_credits`;
            }, 500);
          }
          return;
        } else {
          const errorMessage = getUploadApiErrorMessage(errorKey);
          toast.error(<span>{errorMessage}</span>);
          trackAnalyticsEvent("GenerationFailed", {
            tool: "image_generator",
            mode,
            model: selectedImageModelId,
            generation_id: result.generation_id,
            error_code: errorKey,
          });
          showGenerationFailure(errorKey, errorMessage);
        }
      }
    } catch (error) {
      console.error("Error generating image:", error);
      trackAnalyticsEvent("GenerationFailed", {
        tool: "image_generator",
        mode: isEditMode ? "image_to_image" : "text_to_image",
        model: selectedImageModelId,
        error_code: "network_error",
      });
      toast.error(<span>{t("upload.generation_failed_retry")}</span>);
      showGenerationFailure("network_error", error instanceof Error ? error.message : undefined);
      setProgressPercent(0);
      setGenerationProgress("");
    } finally {
      if (!pollingOwnsLock) {
        setIsGenerating(false);
        isGeneratingRef.current = false;
        isSubmittingRef.current = false;
      }
    }
  };

  // 新增轮询函数
  const pollTaskStatus = async (generationId: string) => {
    const progressWindowAttempts = 300;
    const slowPollingAfterAttempts = 1800;
    let attempts = 0;
    activeGenerationIdRef.current = generationId;

    const poll = async () => {
      if (
        !isGeneratingRef.current ||
        activeGenerationIdRef.current !== generationId
      ) {
        return;
      }

      attempts++;
      
      // 设置进度（基于尝试次数）
      const baseProgress = 5;
      const maxProgress = 85;
      const progress = Math.min(
        baseProgress + (attempts / progressWindowAttempts) * (maxProgress - baseProgress),
        maxProgress
      );
      setProgressPercent(progress);
      
      // 根据不同阶段显示不同的进度信息
      if (attempts < 10) {
        setGenerationProgress(t("upload.progress_start"));
      } else if (attempts < 30) {
        setGenerationProgress(t("upload.progress_analyzing"));
      } else if (attempts < 60) {
        setGenerationProgress(t("upload.progress_creating"));
      } else if (attempts < 120) {
        setGenerationProgress(t("upload.progress_almost"));
      } else {
        setGenerationProgress(t("upload.generating_magic"));
      }

      try {
        // 添加超时控制，避免单个请求耗时过长
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000); // 5秒超时
        
        const response = await fetch(`${getTaskStatusEndpoint()}?generation_id=${generationId}`, {
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        
        const data = await response.json();

        if (data.success && data.data) {
          const { status, generated_image_url, error_message, error_code } = data.data;

          if (status === 'completed') {
            trackAnalyticsEvent("GenerationCompleted", {
              tool: "image_generator",
              model: selectedImageModelId,
              output_count: 1,
              generation_id: generationId,
            });
            setProgressPercent(100);
            setGenerationProgress(t("upload.progress_complete"));
            setTimeout(() => {
              clearGenerationFailure();
              setLastSubmittedInputPreview(pendingInputPreviewRef.current);
              setGeneratedImage(generated_image_url);
              void refreshUserCredits?.();
              toast.success(<span>{t("upload.generation_success")}</span>);
              setIsGenerating(false);
              isGeneratingRef.current = false;
              isSubmittingRef.current = false;
              activeGenerationIdRef.current = null;
              if (!session?.user) {
                window.dispatchEvent(new CustomEvent("affinity:prompt-onetap"));
              }
            }, 500);
            return;
          }

          if (status === 'failed') {
            trackAnalyticsEvent("GenerationFailed", {
              tool: "image_generator",
              model: selectedImageModelId,
              generation_id: generationId,
              error_code: error_code || "generation_failed",
            });
            showGenerationFailure(error_code, error_message);
            setProgressPercent(0);
            setGenerationProgress("");
            return;
          }
        }

        // 本地轮询超时不等于供应商失败或已退款；只有服务端父任务终态才结束。
        setTimeout(poll, attempts < slowPollingAfterAttempts ? 2000 : 10000);
      } catch (error) {
        console.error("轮询失败:", error);

        if (error instanceof Error && error.name === 'AbortError') {
          console.log("请求超时，继续轮询...");
        }

        setTimeout(poll, attempts < slowPollingAfterAttempts ? 2000 : 10000);
      }
    };

    // 确保轮询前状态正确
    setIsGenerating(true);
    isGeneratingRef.current = true;
    clearGenerationFailure();
    setProgressPercent(0);
    setGenerationProgress(t("upload.progress_start"));
    
    poll();
  };

  const showGenerationFailure = (errorCode?: string, rawMessage?: string) => {
    // Only explicit server refund codes may display a refund confirmation.
    setGenerationFailure({ errorCode: errorCode || "generation_failed", rawMessage });
    setIsGenerating(false);
    isGeneratingRef.current = false;
    isSubmittingRef.current = false;
    activeGenerationIdRef.current = null;
  };

  const clearGenerationFailure = () => setGenerationFailure(null);

  const FailurePreview = () => {
    if (!generationFailure) return null;
    return (
      <div className="rounded-xl border border-red-200 bg-red-50/80 p-4 sm:p-5 shadow-sm">
        <div className="flex flex-col items-center text-center sm:items-start sm:text-left">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-red-100 text-red-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h3 className="text-base sm:text-lg font-semibold text-red-950"><span>{t("upload.failure_preview.title")}</span></h3>
          <p className="mt-2 text-sm leading-relaxed text-red-900/80"><span>{getUploadApiErrorMessage(generationFailure.errorCode)}</span></p>
          {generationFailure.errorCode.endsWith("_refunded") && (
            <p className="mt-2 text-xs leading-relaxed text-red-800/70"><span>{t("upload.failure_preview.refund_note")}</span></p>
          )}
          {generationFailure.errorCode !== "generation_policy_refunded" && (
            <Button type="button" onClick={handleGenerateDesign} disabled={isGenerating} className="mt-4 h-11 w-full bg-red-600 text-white hover:bg-red-700 sm:w-auto">
              {isGenerating ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /><span>{t("upload.generating_text")}</span></> : <><RotateCcw className="mr-2 h-4 w-4" /><span>{t("upload.failure_preview.retry_button")}</span></>}
            </Button>
          )}
        </div>
      </div>
    );
  };

  const handleDownload = async () => {
    if (!generatedImage || isDownloading) return;

    setIsDownloading(true);

    try {
      if (!isPaidUser && !stockImageMatch) {
        await new Promise((resolve) => window.setTimeout(resolve, 10000));
      }

      await downloadPhoto(
        generatedImage,
        `${stockImageMatch ? `stock-${stockImageMatch.provider}` : "ai-generated"}-${Date.now()}.png`,
      );
      if (stockImageMatch) {
        void fetch("/api/stock-image-download", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ match_id: stockImageMatch.match_id }),
          keepalive: true,
        }).catch((error) => {
          console.warn("Stock image download tracking failed:", error);
        });
        trackAnalyticsEvent("StockImageDownloaded", {
          provider: stockImageMatch.provider,
        });
      }
      toast.success(<span>{t("upload.download_success")}</span>);
      setDownloadCompletedSignal(Date.now());
    } catch (error) {
      console.error("Error downloading image:", error);
      toast.error(<span>{t("upload.download_failed")}</span>);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleImageToVideo = (handoff: ImageToVideoHandoff) => {
    if (onImageToVideo) {
      onImageToVideo(handoff);
      return;
    }

    setVideoHandoff({ ...handoff, requestId: Date.now() });
    setActiveTab("video");
    window.requestAnimationFrame(() => {
      document
        .getElementById(embedded ? "create-generator" : "upload-section")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const gardenStyles = [
    "Japanese Zen",
    "English Cottage", 
    "Modern Minimalist",
    "Mediterranean",
    "Tropical Paradise",
    "Desert Oasis",
    "Prairie Wildflower",
    "French Formal",
    "Rustic Country",
    "Contemporary Urban"
  ];



  return (
    <>
      <section data-annual-blocking={isGenerating || isBatchBusy ? "true" : undefined}
        ref={embedded ? undefined : ref}
        id={embedded ? "create-generator" : "upload-section"}
        data-model-generation-workspace
        className={`relative ${
          embedded
            ? "overflow-visible bg-transparent py-0 opacity-100"
            : `overflow-hidden bg-background py-4 transition-all duration-1000 md:py-5 ${
                isVisible
                  ? "translate-y-0 opacity-100"
                  : "translate-y-20 opacity-0"
              }`
        }`}
      >
      <SubmissionRecovery owner={user?.uuid} kind="image" />
{!embedded && <AnnualUpsellCard placement="hero" />}
      {/* 暖黑渐变背景 */}
      {!embedded && <div className="absolute inset-0 hero-gradient opacity-90"></div>}
      {!embedded && <div className="absolute inset-0 bg-gradient-to-br from-emerald-200/5 via-transparent to-teal-200/5"></div>}
      {/* 外层容器边界，形成整块组件的可见边框 */}
      {!embedded && <div className="pointer-events-none absolute inset-3 hidden rounded-3xl border border-border/60 sm:block"></div>}
      
      {/* 背景装饰已移除 */}

      <div className={embedded ? "relative z-10 w-full" : "landing-wide-shell"}>
        <div className="w-full">
          {!embedded && <div className="mx-auto mb-5 max-w-6xl text-center sm:mb-6 md:mb-8">
            <h1 className="mx-auto max-w-[1600px] text-balance text-[clamp(2rem,3vw,3.25rem)] font-black leading-[1.02] tracking-[-0.035em] text-white xl:whitespace-nowrap">
              {t("hero.title")}
            </h1>
            <p className="mx-auto mt-3 max-w-5xl text-balance text-base font-semibold leading-6 text-muted-foreground sm:text-lg md:text-xl">
              {t("hero.subtitle")}
            </p>
          </div>}
          {/* Raphael-style two-level creation switcher. Business modes remain unchanged. */}
          {!imageOnly && !hideMediaTabs && <div className="home-generator-switcher mx-auto w-full max-w-2xl px-1">
            <Tabs
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as "video" | "image")}
              className="w-full"
            >
              <TabsList className="grid h-14 w-full grid-cols-2 rounded-2xl border border-white/10 bg-white/[0.045] p-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.22)] backdrop-blur-sm sm:backdrop-blur-xl">
                <TabsTrigger value="image" className="h-full rounded-xl text-sm font-black text-slate-400 transition-all data-[state=active]:bg-emerald-400 data-[state=active]:text-emerald-950 data-[state=active]:shadow-[0_10px_28px_rgba(52,211,153,0.22)] sm:text-base">
                  <ImageIcon className="mr-2 h-4 w-4" />
                  <span>AI Image</span>
                </TabsTrigger>
                <TabsTrigger value="video" className="h-full rounded-xl text-sm font-black text-slate-400 transition-all data-[state=active]:bg-emerald-400 data-[state=active]:text-emerald-950 data-[state=active]:shadow-[0_10px_28px_rgba(52,211,153,0.22)] sm:text-base">
                  <Video className="mr-2 h-4 w-4" />
                  <span>AI Video</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>

          </div>}
          {/* 大卡片容器 */}
          <Card className={`mx-auto w-full ${embedded ? "max-w-[1680px]" : "max-w-[1440px]"} rounded-2xl border border-white/10 bg-card/95 p-3 shadow-[0_24px_80px_rgba(0,0,0,0.55)] backdrop-blur-sm sm:rounded-3xl sm:bg-card/90 sm:backdrop-blur-xl ${activeTab === "video" ? "affinity-studio-media-card" : "affinity-studio-workbench"}`}>
            {activeTab === "video" ? (
              <HomeVideoGenerator
                key={videoHandoff?.requestId || "default-video-generator"}
                mode={videoHandoff ? "image_to_video" : initialVideoMode}
                initialModelId={resolvedInitialVideoModelId}
                initialReferenceUrl={
                  videoHandoff?.imageUrl ||
                  (initialMedia === "video" ? initialReferenceUrl : undefined)
                }
                initialPrompt={
                  videoHandoff?.prompt ||
                  (initialMedia === "video" ? initialPrompt : "")
                }
                initialAspectRatio={
                  videoHandoff?.aspectRatio || initialAspectRatio
                }
                honorRouteParams={
                  !videoHandoff &&
                  !(initialVideoMode === "image_to_video" && initialReferenceUrl)
                }
                appliedPrompt={appliedVideoPrompt}
                onSwitchToTextToImage={
                  hideMediaTabs ? undefined : () => setActiveTab("image")
                }
                redirectToCreateOnStart={redirectToCreateOnStart}
                errorMessages={videoErrorMessages}
                creditsLabel={videoCreditsLabel}
                onGenerationStarted={
                  embedded ? () => router.refresh() : undefined
                }
              />
            ) : (
              <div className="home-image-creator">
                {embedded && (
                  <div className="mb-3 space-y-2.5">
                    {/* Dual-mode switcher: Edit Photo (photo-editor first) vs Create Image (text-to-image) */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div
                        role="tablist"
                        aria-label="Studio workspace mode"
                        className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-black/50 p-1"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={composerMode === "edit"}
                          onClick={() => {
                            setComposerMode("edit");
                            trackAnalyticsEvent("homepage_control_clicked", {
                              action: "composer_mode_edit",
                              source: workflowPreset,
                            });
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            composerMode === "edit"
                              ? "bg-[#a7f175] text-[#0b0e09] shadow"
                              : "text-[#b8b3aa] hover:text-white"
                          }`}
                        >
                          <Wand2 className="size-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {t("studioWorkflow.modeEdit", {
                              defaultMessage: "Edit Photo",
                            })}
                          </span>
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={composerMode === "create"}
                          onClick={() => {
                            setComposerMode("create");
                            trackAnalyticsEvent("homepage_control_clicked", {
                              action: "composer_mode_create",
                              source: workflowPreset,
                            });
                          }}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            composerMode === "create"
                              ? "bg-[#a7f175] text-[#0b0e09] shadow"
                              : "text-[#b8b3aa] hover:text-white"
                          }`}
                        >
                          <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {t("studioWorkflow.modeCreate", {
                              defaultMessage: "Create Image",
                            })}
                          </span>
                        </button>
                      </div>

                      {/* One-click photo edit presets (zero-prompt workflow) */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {WORKFLOW_PRESET_ACTIONS[workflowPreset].map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              setPrompt(preset.prompt);
                              trackAnalyticsEvent("homepage_control_clicked", {
                                action: `preset_${preset.id}`,
                                source: workflowPreset,
                              });
                              if (
                                (workflowPreset === "photo-enhancer" ||
                                  workflowPreset === "product-studio") &&
                                uploadedImagesRef.current.length === 0
                              ) {
                                document
                                  .getElementById("home-image-reference-upload")
                                  ?.click();
                              }
                            }}
                            className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-[#dcd7ce] transition hover:border-[#a7f175]/60 hover:bg-[#a7f175]/12 hover:text-[#a7f175]"
                          >
                            <span>
                              {t(preset.labelKey, {
                                defaultMessage: preset.fallbackLabel,
                              })}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Photo-editor first dropzone & 3 one-click samples when in Edit Photo mode */}
                    {composerMode === "edit" && uploadedImagePreviews.length === 0 && (
                      <div className="flex flex-col items-stretch justify-between gap-2.5 rounded-2xl border border-dashed border-[#a7f175]/35 bg-[#a7f175]/[0.05] px-3.5 py-2.5 sm:flex-row sm:items-center">
                        <button
                          type="button"
                          onClick={() =>
                            document
                              .getElementById("home-image-reference-upload")
                              ?.click()
                          }
                          className="flex min-w-0 flex-1 items-center gap-3 text-left transition hover:opacity-90"
                        >
                          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#a7f175]/15 text-[#a7f175]">
                            <Upload className="size-5" aria-hidden="true" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-bold text-white sm:text-sm">
                              {t("studioWorkflow.dropPhotoTitle", {
                                defaultMessage: "Upload your photo to edit with AI",
                              })}
                            </span>
                            <span className="mt-0.5 block text-[11px] text-[#a8a39b]">
                              {t("studioWorkflow.dropPhotoHint", {
                                defaultMessage:
                                  "JPG, PNG, WebP · Or pick a sample photo to test instantly",
                              })}
                            </span>
                          </span>
                        </button>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="hidden text-[11px] font-semibold text-[#9e9990] md:inline">
                            <span>
                              {t("studioWorkflow.trySampleLabel", {
                                defaultMessage: "Try sample:",
                              })}
                            </span>
                          </span>
                          {WORKFLOW_SAMPLE_PHOTOS.map((sample) => (
                            <button
                              key={sample.id}
                              type="button"
                              onClick={() =>
                                void loadSampleOrHandoffRef.current({
                                  imageUrl: sample.src,
                                  prompt: sample.prompt,
                                  replaceExisting: true,
                                })
                              }
                              className="group inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-black/45 p-1 pr-2 text-[11px] font-semibold text-[#e6e1d8] transition hover:border-[#a7f175]/60 hover:text-[#a7f175]"
                            >
                              <img
                                src={sample.src}
                                alt={sample.fallbackLabel}
                                width={28}
                                height={28}
                                className="size-7 rounded-lg object-cover"
                              />
                              <span>
                                {t(sample.labelKey, {
                                  defaultMessage: sample.fallbackLabel,
                                })}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <div
                  className="home-image-creator__composer"
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                >
                  <div className="home-image-creator__prompt-wrap">
                    <div
                      className={`home-image-creator__reference-rail ${
                        uploadedImagePreviews.length > 0 ? "has-references" : ""
                      } ${
                        uploadedImagePreviews.length > 1 ? "has-multiple-references" : ""
                      } ${
                        referencesExpanded ? "is-expanded" : ""
                      }`}
                      onPointerEnter={() => {
                        if (
                          uploadedImagePreviews.length > 1 &&
                          window.matchMedia(
                            "(hover: hover) and (pointer: fine)"
                          ).matches
                        ) {
                          setReferencesExpanded(true);
                        }
                      }}
                      onPointerLeave={() => {
                        if (
                          uploadedImagePreviews.length > 1 &&
                          window.matchMedia(
                            "(hover: hover) and (pointer: fine)"
                          ).matches
                        ) {
                          setReferencesExpanded(false);
                        }
                      }}
                    >
                      {uploadedImagePreviews.length === 0 ? (
                        <button
                          type="button"
                          className="home-image-creator__reference-card"
                          onClick={() =>
                            document
                              .getElementById("home-image-reference-upload")
                              ?.click()
                          }
                          aria-label={t("upload.upload_image_label")}
                        >
                          <Plus className="h-6 w-6" />
                          <span>{referenceLabel}</span>
                          <small>{upToImages}</small>
                        </button>
                      ) : (
                        <>
                          <div
                            className="home-image-creator__reference-stack"
                            role="button"
                            tabIndex={0}
                            aria-expanded={referencesExpanded}
                            aria-label={manageReferences}
                            onClick={() => {
                              const supportsHover = window.matchMedia(
                                "(hover: hover) and (pointer: fine)"
                              ).matches;
                              if (uploadedImagePreviews.length > 1) {
                                setReferencesExpanded((expanded) =>
                                  supportsHover ? true : !expanded
                                );
                              }
                            }}
                            onKeyDown={(event) => {
                              if (
                                uploadedImagePreviews.length > 1 &&
                                (event.key === "Enter" || event.key === " ")
                              ) {
                                event.preventDefault();
                                setReferencesExpanded((expanded) => !expanded);
                              }
                            }}
                          >
                            {uploadedImagePreviews.map((url, idx) => (
                              <div
                                key={`${url}-${idx}`}
                                className="home-image-creator__reference-thumb"
                                style={
                                  {
                                    "--reference-offset": `${Math.min(
                                      idx,
                                      2
                                    ) * 9}px`,
                                    "--reference-rotation": `${
                                      ((idx % 3) - 1) * 4
                                    }deg`,
                                    "--reference-layer": idx + 1,
                                  } as CSSProperties
                                }
                              >
                                {imageLoadErrors.has(idx) ? (
                                  <div className="home-image-creator__reference-error">
                                    <ImageIcon className="h-4 w-4" />
                                  </div>
                                ) : (
                                  <>
                                    {imageLoadingStates.has(idx) && (
                                      <span className="home-image-creator__reference-loading">
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                      </span>
                                    )}
                                    <img
                                      src={url}
                                      alt={t("upload.upload_image_alt")}
                                      onLoad={() => handleImageLoad(idx)}
                                      onError={() => handleImageError(idx)}
                                    />
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleRemoveUploadedImage(idx);
                                  }}
                                  aria-label={t("upload.remove_image")}
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                          {uploadedImagePreviews.length < MAX_IMAGES && (
                            <button
                              type="button"
                              className="home-image-creator__reference-add-card"
                              onClick={() =>
                                document
                                  .getElementById(
                                    "home-image-reference-upload"
                                  )
                                  ?.click()
                              }
                              aria-label={t("upload.upload_image_label")}
                            >
                              <Plus className="h-6 w-6" />
                            </button>
                          )}
                          <button
                            type="button"
                            className="home-image-creator__reference-total"
                            onClick={() => {
                              const supportsHover = window.matchMedia(
                                "(hover: hover) and (pointer: fine)"
                              ).matches;
                              if (uploadedImagePreviews.length > 1) {
                                setReferencesExpanded((expanded) =>
                                  supportsHover ? true : !expanded
                                );
                              }
                            }}
                            aria-expanded={referencesExpanded}
                            aria-label={
                              referencesExpanded
                                ? collapseReferences
                                : expandReferences
                            }
                          >
                            <Images className="h-3.5 w-3.5" />
                            <span>
                              {uploadedImagePreviews.length}/{MAX_IMAGES}
                            </span>
                          </button>
                        </>
                      )}
                    </div>

                    <Textarea
                      value={prompt}
                      onChange={(event) => setPrompt(event.target.value)}
                      placeholder={animatedPromptPlaceholder}
                      aria-label={promptPlaceholder}
                      className="home-image-creator__prompt"
                      maxLength={MAX_PROMPT_LENGTH}
                    />
                    <span
                      className="home-image-creator__prompt-meta"
                      translate="no"
                    >
                      <Sparkles aria-hidden="true" />
                      <span>
                        {prompt.length}/{MAX_PROMPT_LENGTH}
                      </span>
                    </span>
                  </div>

                  <input
                    id="home-image-reference-upload"
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  <div className="home-image-creator__toolbar">
                    <div className="home-image-creator__tools">
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            className="home-image-model-trigger"
                            onClick={() => {
                              if (embedded) {
                                trackAnalyticsEvent("homepage_control_clicked", {
                                  action: "image_model_selector",
                                  source: "ai_image",
                                });
                              }
                            }}
                            aria-label={t("upload.model_version_label")}
                            disabled={
                              isGenerating ||
                              isBatchBusy ||
                              isPreparingImages
                            }
                          >
                            <ImageModelLogo
                              provider={selectedImageModel.provider}
                            />
                            <span
                              className="notranslate home-image-model-trigger__name"
                              translate="no"
                            >
                              {t(selectedImageModel.nameKey)}
                            </span>
                            <span className="home-image-model-badge">
                              {t(selectedImageModel.badgeKey)}
                            </span>
                            <ChevronDown className="home-image-model-trigger__chevron" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="start"
                          side="top"
                          sideOffset={10}
                          collisionPadding={12}
                          className="home-image-model-menu"
                        >
                          <DropdownMenuLabel className="home-image-model-menu__label">
                            {t("upload.model_version_label")}
                          </DropdownMenuLabel>
                          {IMAGE_MODEL_DISPLAY_OPTIONS.map((model) => {
                            const isSelected =
                              model.id === selectedImageModelId;

                            return (
                              <DropdownMenuItem
                                key={model.id}
                                className="home-image-model-option"
                                data-selected={isSelected ? "true" : "false"}
                                onSelect={() => {
                                  if (model.id === "qwen-image" && uploadedImages.length > 1) {
                                    toast.error(<span>{t("upload.qwen_single_reference")}</span>);
                                    return;
                                  }
                                  if (model.id === "qwen-image" && !["auto","1:1","16:9","9:16","4:3","3:4"].includes(aspectRatio)) setAspectRatio("1:1");
                                  setSelectedImageModelId(model.id);
                                }}
                              >
                                <ImageModelLogo provider={model.provider} />
                                <span className="home-image-model-option__body">
                                  <span className="home-image-model-option__heading">
                                    <span
                                      className="notranslate home-image-model-option__name"
                                      translate="no"
                                    >
                                      {t(model.nameKey)}
                                    </span>
                                    <span className="home-image-model-badge">
                                      {t(model.badgeKey)}
                                    </span>
                                  </span>
                                  <span className="home-image-model-option__description">
                                    {t(model.descriptionKey)}
                                  </span>
                                  <span className="home-image-model-option__meta">
                                    <span>
                                      <Coins aria-hidden="true" />
                                      {t("upload.model_credits", {
                                        count: model.credits,
                                      })}
                                    </span>
                                    {model.seconds !== undefined && <span>
                                      <Clock3 aria-hidden="true" />
                                      {t("upload.model_estimated_time", {
                                        count: model.seconds,
                                      })}
                                    </span>}
                                  </span>
                                </span>
                                {isSelected ? (
                                  <Check
                                    className="home-image-model-option__check"
                                    aria-hidden="true"
                                  />
                                ) : null}
                              </DropdownMenuItem>
                            );
                          })}
                        </DropdownMenuContent>
                      </DropdownMenu>

                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            className="home-image-creator__settings-trigger"
                            onClick={() => {
                              if (embedded) {
                                trackAnalyticsEvent("homepage_control_clicked", {
                                  action: "image_settings",
                                  source: "ai_image",
                                });
                              }
                            }}
                            disabled={
                              isGenerating ||
                              isBatchBusy ||
                              isPreparingImages
                            }
                          >
                            <span>
                              <MonitorSmartphone className="h-4 w-4" />
                              {aspectRatio}
                            </span>
                            <i />
                            <span>
                              <Images className="h-4 w-4" />
                              {outputCount}
                            </span>
                            <ChevronDown className="h-3.5 w-3.5" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent
                          align="start"
                          side="top"
                          sideOffset={10}
                          className="home-image-settings-menu"
                        >
                          <DropdownMenuLabel>
                            {t("upload.aspect_ratio_label")}
                          </DropdownMenuLabel>
                          <DropdownMenuRadioGroup
                            value={aspectRatio}
                            onValueChange={setAspectRatio}
                            className="home-image-ratio-menu__grid"
                          >
                            {ASPECT_RATIO_OPTIONS.filter(option => selectedImageModelId !== "qwen-image" || ["auto","1:1","16:9","9:16","4:3","3:4"].includes(option.value)).map((option) => (
                              <DropdownMenuRadioItem
                                key={option.value}
                                value={option.value}
                                className="home-image-ratio-menu__item"
                                onSelect={(event) => event.preventDefault()}
                              >
                                <AspectRatioIcon
                                  width={option.width}
                                  height={option.height}
                                />
                                <span>
                                  {option.value === "auto"
                                    ? imageWorkspaceCopy?.auto_ratio ||
                                      t("upload.aspect_ratio.auto")
                                    : option.label}
                                </span>
                              </DropdownMenuRadioItem>
                            ))}
                          </DropdownMenuRadioGroup>

                          <div className="home-image-settings-menu__section">
                            <DropdownMenuLabel>
                              {t("upload.output_count_label")}
                            </DropdownMenuLabel>
                            <DropdownMenuRadioGroup
                              value={String(outputCount)}
                              onValueChange={(value) =>
                                setOutputCount(
                                  Number(value) as (typeof OUTPUT_COUNT_OPTIONS)[number]
                                )
                              }
                              className="home-image-settings-menu__count"
                            >
                              {OUTPUT_COUNT_OPTIONS.map((count) => (
                                <DropdownMenuRadioItem
                                  key={count}
                                  value={String(count)}
                                  className="home-image-settings-menu__count-item"
                                  onSelect={(event) => event.preventDefault()}
                                >
                                  <span>{count}</span>
                                </DropdownMenuRadioItem>
                              ))}
                            </DropdownMenuRadioGroup>
                          </div>

                          <p className="home-image-settings-menu__cost">
                            {t("upload.output_count_cost", {
                              credits: outputCount * imageCreditCost(selectedImageModelId),
                            })}
                          </p>
                        </DropdownMenuContent>
                      </DropdownMenu>

                      <ImageTemplatePicker
                        prompt={prompt}
                        disabled={
                          isGenerating || isBatchBusy || isPreparingImages
                        }
                        onApply={handleApplyImageTemplate}
                      />

                      <ImageStylePicker
                        value={selectedStyle}
                        onChange={handleImageStyleChange}
                        disabled={
                          isGenerating || isBatchBusy || isPreparingImages
                        }
                      />
                    </div>

                    <div className="home-image-creator__actions">
                      <Button
                        type="button"
                        onClick={handleGenerateDesign}
                        className="home-image-creator__generate"
                        disabled={
                          isGenerating ||
                          isBatchBusy ||
                          isPreparingImages
                        }
                      >
                        {isGenerating || isBatchBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Sparkles className="h-4 w-4" />
                        )}
                        <span>
                          {embedded &&
                          (composerMode === "edit" || uploadedImagePreviews.length > 0)
                            ? t("studioWorkflow.applyEditCta", {
                                defaultMessage: "Apply AI Edit",
                              })
                            : t("upload.generate_button")}
                        </span>
                        <strong translate="no">
                          {t("upload.output_count_cost", {
                            credits: outputCount * imageCreditCost(selectedImageModelId),
                          })}
                        </strong>
                      </Button>
                    </div>
                  </div>

                  {(isGenerating || isBatchBusy) && (
                    <div className="home-image-creator__progress">
                      <span style={{ width: `${progressPercent}%` }} />
                      <p>
                        {generationProgress || t("upload.progress_creating")}
                      </p>
                      {!isPaidUser && (
                        <div className="home-image-creator__upgrade-prompt">
                          <span>
                            <Zap className="h-4 w-4" />
                            {t("upload.skip_queue_hint")}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setShowPricingModal(true)}
                          >
                            {t("upload.skip_queue_cta")}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {(generationFailure ||
                  stockImageMatch ||
                  (!redirectToCreateOnStart &&
                    (batchItems.length > 0 || generatedImage))) && (
                  <div
                    className="home-image-creator__result"
                  >
                    {generationFailure ? (
                      <FailurePreview />
                    ) : batchItems.length > 0 ? (
                      renderBatchPreview()
                    ) : generatedImage ? (
                      <div className="home-image-creator__generated">
                        <div className="home-image-creator__result-heading">
                          <div>
                            <span>{t("upload.generated_image_title")}</span>
                            <p>{prompt}</p>
                          </div>
                        </div>
                        {lastSubmittedInputPreview ? (
                          <ResultBeforeAfter
                            beforeSrc={lastSubmittedInputPreview}
                            afterSrc={generatedImage}
                            beforeLabel={t("studioWorkflow.beforeLabel", {
                              defaultMessage: "Original",
                            })}
                            afterLabel={t("studioWorkflow.afterLabel", {
                              defaultMessage: "AI Edited",
                            })}
                            alt={
                              imageWorkspaceCopy?.generated_image_alt ||
                              t("upload.generated_image_title")
                            }
                          />
                        ) : (
                          <RetryImage
                            src={generatedImage}
                            alt={
                              imageWorkspaceCopy?.generated_image_alt ||
                              t("upload.generated_image_title")
                            }
                          />
                        )}
                        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-black/40 p-2.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isChainingEdit}
                            onClick={() => void handleChainEditResult()}
                            className="min-h-9 rounded-xl border-[#a7f175]/40 bg-[#a7f175]/10 text-xs font-bold text-[#a7f175] hover:bg-[#a7f175]/20"
                          >
                            {isChainingEdit ? (
                              <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Wand2 className="mr-1.5 size-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {t("studioWorkflow.chainEditCta", {
                                defaultMessage: "Edit Again (Chain)",
                              })}
                            </span>
                          </Button>
                          {onOpenInPixelLab && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                trackAnalyticsEvent("ResultOpenPixelLabClicked", {
                                  workflow: workflowPreset,
                                });
                                onOpenInPixelLab(generatedImage);
                              }}
                              className="min-h-9 rounded-xl border-white/15 bg-white/[0.04] text-xs font-semibold text-white hover:border-[#00d4ff]/60 hover:text-[#00d4ff]"
                            >
                              <SlidersHorizontal className="mr-1.5 size-3.5" aria-hidden="true" />
                              <span>
                                {t("studioWorkflow.fineTunePixelLabCta", {
                                  defaultMessage: "Fine-tune in Pixel Lab",
                                })}
                              </span>
                            </Button>
                          )}
                          {workflowPreset === "vector-studio" && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={isExportingSvg}
                              onClick={() => void handleExportVectorSvg()}
                              className="min-h-9 rounded-xl bg-[#a7f175] text-xs font-black text-[#0b0e09] hover:bg-[#baf690]"
                            >
                              {isExportingSvg ? (
                                <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <FileCode2 className="mr-1.5 size-3.5" aria-hidden="true" />
                              )}
                              <span>
                                {t("studioWorkflow.exportSvgProCta", {
                                  defaultMessage: "Export True SVG",
                                })}
                              </span>
                              {!isPaidUser && (
                                <span
                                  translate="no"
                                  className="notranslate ml-1.5 rounded bg-black/20 px-1.5 py-0.5 text-[10px] font-black uppercase"
                                >
                                  PRO
                                </span>
                              )}
                            </Button>
                          )}
                          {!isPaidUser && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                trackAnalyticsEvent("ResultUpscaleProClicked", {
                                  workflow: workflowPreset,
                                });
                                setShowPricingModal(true);
                              }}
                              className="min-h-9 rounded-xl border-amber-300/35 bg-amber-300/10 text-xs font-bold text-amber-200 hover:bg-amber-300/20"
                            >
                              <Zap className="mr-1.5 size-3.5" aria-hidden="true" />
                              <span>
                                {t("studioWorkflow.upscale4kProCta", {
                                  defaultMessage: "4K Pro Export",
                                })}
                              </span>
                              <span
                                translate="no"
                                className="notranslate ml-1 font-black text-amber-100"
                              >
                                $4.99
                              </span>
                            </Button>
                          )}
                        </div>
                        <ImageResultActions
                          imageUrl={generatedImage}
                          prompt={prompt}
                          aspectRatio={aspectRatio}
                          modelId={selectedImageModelId}
                          modelLabel={t(selectedImageModel.nameKey)}
                          source="home_image_result"
                          isDownloading={isDownloading}
                          downloadCompletedSignal={downloadCompletedSignal}
                          onDownload={handleDownload}
                          onRegenerate={handleGenerateDesign}
                          onImageToVideo={handleImageToVideo}
                          className="mt-3"
                        />
                        <AnnualUpsellCard placement="result" />
                      </div>
                    ) : null}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>
      </section>

      {!embedded && isFloatingPromptVisible && (
        <div
          className={`home-floating-creator ${
            isFloatingPromptExpanded
              ? "home-floating-creator--expanded"
              : "home-floating-creator--collapsed"
          }`}
          data-testid="floating-creator-shell"
        >
          {!isFloatingPromptExpanded ? (
            <button
              type="button"
              className="home-floating-creator__trigger"
              onClick={expandFloatingPrompt}
              data-testid="floating-creator-trigger"
              aria-label={promptPlaceholder}
            >
              <span className="home-floating-creator__trigger-icon">
                <ImageIcon aria-hidden="true" />
              </span>
              <span className="home-floating-creator__trigger-copy">
                {prompt.trim() || promptPlaceholder}
              </span>
              <span className="home-floating-creator__trigger-action">
                <ArrowUp aria-hidden="true" />
              </span>
            </button>
          ) : (
            <div
              className="home-floating-creator__panel"
              data-testid="floating-creator-panel"
              role="region"
              aria-label={promptPlaceholder}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setIsFloatingPromptExpanded(false);
                }
              }}
            >
              <button
                type="button"
                className="home-floating-creator__collapse"
                onClick={() => setIsFloatingPromptExpanded(false)}
                data-testid="floating-creator-collapse"
                aria-label="Collapse creator"
              >
                <Minimize2 aria-hidden="true" />
              </button>

              <div className="home-floating-creator__prompt-row">
                <button
                  type="button"
                  className="home-floating-creator__reference"
                  onClick={() =>
                    document
                      .getElementById("home-image-reference-upload")
                      ?.click()
                  }
                  disabled={isPreparingImages}
                  aria-label={t("upload.upload_image_label")}
                >
                  {isPreparingImages ? (
                    <Loader2 className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus aria-hidden="true" />
                  )}
                  <span>Reference</span>
                  <small>
                    {uploadedImagePreviews.length > 0
                      ? `${uploadedImagePreviews.length}/${MAX_IMAGES}`
                      : `Up to ${MAX_IMAGES}`}
                  </small>
                </button>

                <div className="home-floating-creator__prompt-field">
                  <Textarea
                    ref={floatingPromptRef}
                    value={prompt}
                    onChange={(event) => setPrompt(event.target.value)}
                    placeholder={promptPlaceholder}
                    aria-label={promptPlaceholder}
                    className="home-floating-creator__textarea"
                    data-testid="floating-creator-textarea"
                    maxLength={MAX_PROMPT_LENGTH}
                  />
                  <span className="home-floating-creator__count" translate="no">
                    {prompt.length}/{MAX_PROMPT_LENGTH}
                  </span>
                </div>
              </div>

              <div className="home-floating-creator__toolbar">
                <div className="home-floating-creator__tools">
                  <span className="home-floating-creator__mode">
                    <Sparkles aria-hidden="true" />
                    {imageMode === "edit" ? "AI Image Edit" : "AI Image"}
                  </span>

                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="home-floating-creator__settings"
                        disabled={
                          isGenerating || isBatchBusy || isPreparingImages
                        }
                      >
                        <span>
                          <MonitorSmartphone aria-hidden="true" />
                          {aspectRatio}
                        </span>
                        <i />
                        <span>
                          <Images aria-hidden="true" />
                          {outputCount}
                        </span>
                        <ChevronDown aria-hidden="true" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="start"
                      side="top"
                      sideOffset={12}
                      className="home-image-settings-menu"
                    >
                      <DropdownMenuLabel>
                        {t("upload.aspect_ratio_label")}
                      </DropdownMenuLabel>
                      <DropdownMenuRadioGroup
                        value={aspectRatio}
                        onValueChange={setAspectRatio}
                        className="home-image-ratio-menu__grid"
                      >
                        {ASPECT_RATIO_OPTIONS.filter(option => selectedImageModelId !== "qwen-image" || ["auto","1:1","16:9","9:16","4:3","3:4"].includes(option.value)).map((option) => (
                          <DropdownMenuRadioItem
                            key={`floating-${option.value}`}
                            value={option.value}
                            className="home-image-ratio-menu__item"
                            onSelect={(event) => event.preventDefault()}
                          >
                            <AspectRatioIcon
                              width={option.width}
                              height={option.height}
                            />
                            <span>{option.label}</span>
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>

                      <div className="home-image-settings-menu__section">
                        <DropdownMenuLabel>
                          {t("upload.output_count_label")}
                        </DropdownMenuLabel>
                        <DropdownMenuRadioGroup
                          value={String(outputCount)}
                          onValueChange={(value) =>
                            setOutputCount(
                              Number(
                                value
                              ) as (typeof OUTPUT_COUNT_OPTIONS)[number]
                            )
                          }
                          className="home-image-settings-menu__count"
                        >
                          {OUTPUT_COUNT_OPTIONS.map((count) => (
                            <DropdownMenuRadioItem
                              key={`floating-count-${count}`}
                              value={String(count)}
                              className="home-image-settings-menu__count-item"
                              onSelect={(event) => event.preventDefault()}
                            >
                              <span>{count}</span>
                            </DropdownMenuRadioItem>
                          ))}
                        </DropdownMenuRadioGroup>
                      </div>

                      <p className="home-image-settings-menu__cost">
                        {t("upload.output_count_cost", {
                          credits: outputCount * imageCreditCost(selectedImageModelId),
                        })}
                      </p>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <Button
                  type="button"
                  className="home-floating-creator__generate"
                  onClick={handleGenerateDesign}
                  disabled={
                    isGenerating ||
                    isBatchBusy ||
                    isPreparingImages
                  }
                  data-testid="floating-creator-submit"
                  aria-label={t("upload.generate_button")}
                >
                  {isGenerating || isBatchBusy ? (
                    <Loader2 className="animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowUp aria-hidden="true" />
                  )}
                  <span>{t("upload.generate_button")}</span>
                  <strong translate="no">{outputCount * imageCreditCost(selectedImageModelId)}</strong>
                </Button>
              </div>

              {(isGenerating || isBatchBusy) && (
                <div className="home-floating-creator__progress">
                  <span style={{ width: `${progressPercent}%` }} />
                  <p>
                    {generationProgress || t("upload.progress_creating")}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
