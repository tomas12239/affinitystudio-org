"use client";
import { RetryImage } from "@/components/ui/retry-image";
import { moderatedGenerationFetch } from '@/lib/moderated-generation-fetch';
import { videoBrowserSignalHeaders } from '@/lib/video-browser-signal-headers';

import {
  AlertCircle,
  Brush,
  CheckCircle2,
  Download,
  Images,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  UserRoundCheck,
  X,
} from "lucide-react";
import {
  ChangeEvent,
  DragEvent,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSession } from "next-auth/react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useAppContext } from "@/contexts/app";
import {
  consumeImageToolHandoff,
  imageHandoffToFile,
  type ImageToolHandoffTarget,
} from "@/lib/image-tool-handoff";
import { cn } from "@/lib/utils";
import { removeBackgroundInBrowser } from "@/lib/browser-background-remover";
import { cleanUpImageInBrowser } from "@/lib/browser-image-cleanup";
import { uploadUpscaylImage } from "@/lib/upscayl-upload-client";
import downloadPhoto from "@/utils/downloadPhoto";

const MAX_BATCH_IMAGES = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const CREDITS_PER_IMAGE = 10;
const PROCESS_CONCURRENCY = 2;
const POLL_INTERVAL_MS = 2_500;
const STATUS_REQUEST_TIMEOUT_MS = 15_000;
const MAX_POLL_ATTEMPTS = 240;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

type UpscaleScale = 2 | 4 | 6 | 8;
type MaskPoint = { x: number; y: number; size: number };
type ItemStatus =
  | "ready"
  | "uploading"
  | "queued"
  | "processing"
  | "completed"
  | "failed";

type BatchImageItem = {
  id: string;
  file: File;
  previewUrl: string;
  status: ItemStatus;
  clientRequestId: string;
  generationId?: string;
  outputUrl?: string;
  error?: string;
  requestedScale?: UpscaleScale;
  confirmedFailure?: boolean;
  mask: MaskPoint[];
};

export type UpscaylGeneratorCopy = {
  upload_title: string;
  upload_description: string;
  drop_title: string;
  drop_hint: string;
  add_images: string;
  clear_all: string;
  selected_count: string;
  max_batch: string;
  scale_title: string;
  scale_description: string;
  face_enhance: string;
  face_description: string;
  credits_estimate: string;
  credits_unit: string;
  generate: string;
  generating: string;
  results_title: string;
  results_description: string;
  empty_results: string;
  download: string;
  download_all: string;
  retry: string;
  remove: string;
  status_ready: string;
  status_uploading: string;
  status_queued: string;
  status_processing: string;
  status_completed: string;
  status_failed: string;
  invalid_type: string;
  file_too_large: string;
  batch_limit: string;
  authentication_required: string;
  insufficient_credits: string;
  concurrency_limit: string;
  upload_failed: string;
  generation_failed: string;
  status_failed_message: string;
  download_failed: string;
  completed_summary: string;
  mark_watermark?: string;
  mark_watermark_description?: string;
  edit_mask?: string;
  brush_size?: string;
  undo_mask?: string;
  clear_mask?: string;
  mask_required?: string;
  save_mask?: string;
};

type ApiResult = {
  success?: boolean;
  status?: "processing" | "completed" | "failed";
  image?: string;
  generation_id?: string;
  batch_id?: string;
  error?: string;
  code?: string;
  confirmed_failure?: boolean;
};

class UpscaylClientError extends Error {
  confirmedFailure: boolean;

  constructor(message: string, confirmedFailure = false) {
    super(message);
    this.name = "UpscaylClientError";
    this.confirmedFailure = confirmedFailure;
  }
}

function uniqueId(prefix: string) {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}

async function readJson(response: Response): Promise<ApiResult> {
  try {
    return (await response.json()) as ApiResult;
  } catch {
    return {};
  }
}

async function runWithConcurrency<T>(
  values: T[],
  concurrency: number,
  worker: (value: T, index: number) => Promise<void>,
) {
  let nextIndex = 0;
  const runners = Array.from(
    { length: Math.min(concurrency, values.length) },
    async () => {
      while (nextIndex < values.length) {
        const index = nextIndex;
        nextIndex += 1;
        await worker(values[index], index);
      }
    },
  );
  await Promise.all(runners);
}

function statusLabel(status: ItemStatus, copy: UpscaylGeneratorCopy) {
  return copy[`status_${status}` as keyof UpscaylGeneratorCopy];
}

async function createMaskDataUrl(file: File, points: MaskPoint[]) {
  const sourceUrl = URL.createObjectURL(file);
  try {
    const dimensions = await new Promise<{ width: number; height: number }>(
      (resolve, reject) => {
        const image = new Image();
        image.onload = () =>
          resolve({ width: image.naturalWidth, height: image.naturalHeight });
        image.onerror = () => reject(new Error("Unable to decode image"));
        image.src = sourceUrl;
      },
    );
    const canvas = document.createElement("canvas");
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to create mask");
    context.fillStyle = "#000";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#fff";
    for (const point of points) {
      context.beginPath();
      context.arc(
        (point.x / 100) * canvas.width,
        (point.y / 100) * canvas.height,
        ((point.size / 100) * canvas.width) / 2,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

export default function UpscaylGenerator({
  content,
  toolMode = "upscayl",
  generationEnabled = true,
}: {
  content: UpscaylGeneratorCopy;
  toolMode?: "upscayl" | "background-remover" | "watermark-remover";
  generationEnabled?: boolean;
}) {
  const {
    user,
    setUser,
    setShowSignModal,
    setShowPricingModal,
  } = useAppContext();
  const { status: sessionStatus } = useSession();
  const inputRef = useRef<HTMLInputElement>(null);
  const handoffLoadedRef = useRef(false);
  const itemsRef = useRef<BatchImageItem[]>([]);
  const drawingRef = useRef(false);
  const lastMaskPointRef = useRef<MaskPoint | null>(null);
  const [items, setItems] = useState<BatchImageItem[]>([]);
  const [scale, setScale] = useState<UpscaleScale>(4);
  const [faceEnhance, setFaceEnhance] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [running, setRunning] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [maskEditorOpen, setMaskEditorOpen] = useState(false);
  const [brushSize, setBrushSize] = useState(42);
  const isBackgroundRemover = toolMode === "background-remover";
  const isWatermarkRemover = toolMode === "watermark-remover";
  const isRemovalTool = isBackgroundRemover || isWatermarkRemover;
  const isPaidUser = Boolean(user?.credits?.is_recharged);
  const isPlanLoading =
    sessionStatus === "loading" ||
    (sessionStatus === "authenticated" && !user);
  const editingItem = items.find((item) => item.id === editingId);
  const toolApiBase = isRemovalTool ? `/api/${toolMode}` : "/api/upscayl";
  const statusEndpoint = `${toolApiBase}/status/`;
  const generationEndpoint = `${toolApiBase}/generate/`;
  const downloadEndpoint = `${toolApiBase}/download/`;
  const handoffTarget: ImageToolHandoffTarget = isBackgroundRemover
    ? "remove-background"
    : isWatermarkRemover
      ? "remove-watermark"
      : "upscale";

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(
    () => () => {
      itemsRef.current.forEach((item) => {
        URL.revokeObjectURL(item.previewUrl);
        if (item.outputUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(item.outputUrl);
        }
      });
    },
    [],
  );

  const updateItem = useCallback(
    (id: string, patch: Partial<BatchImageItem>) => {
      setItems((current) =>
        current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
      );
    },
    [],
  );

  const addFiles = useCallback(
    (files: File[]) => {
      const remaining = MAX_BATCH_IMAGES - itemsRef.current.length;
      if (remaining <= 0) {
        toast.error(content.batch_limit);
        return;
      }

      const next: BatchImageItem[] = [];
      for (const file of files) {
        if (next.length >= remaining) break;
        if (!ACCEPTED_TYPES.has(file.type)) {
          toast.error(`${file.name}: ${content.invalid_type}`);
          continue;
        }
        if (file.size > MAX_IMAGE_BYTES) {
          toast.error(`${file.name}: ${content.file_too_large}`);
          continue;
        }
        next.push({
          id: uniqueId("item"),
          file,
          previewUrl: URL.createObjectURL(file),
          status: "ready",
          clientRequestId: uniqueId("request"),
          mask: [],
        });
      }

      if (files.length > remaining) toast.error(content.batch_limit);
      if (next.length) {
        setItems((current) => [...current, ...next]);
      }
    },
    [content],
  );

  useEffect(() => {
    if (handoffLoadedRef.current) return;
    handoffLoadedRef.current = true;

    const handoff = consumeImageToolHandoff(handoffTarget);
    if (!handoff) return;

    let cancelled = false;
    void imageHandoffToFile(handoff.imageUrl)
      .then((file) => {
        if (!cancelled) addFiles([file]);
      })
      .catch(() => {
        if (!cancelled) toast.error(content.upload_failed);
      });

    return () => {
      cancelled = true;
    };
  }, [addFiles, content.upload_failed, handoffTarget]);

  const handleFiles = (event: ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(event.target.files || []));
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (!running) addFiles(Array.from(event.dataTransfer.files));
  };

  const removeItem = (id: string) => {
    if (running) return;
    setItems((current) => {
      const target = current.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        if (target.outputUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(target.outputUrl);
        }
      }
      return current.filter((item) => item.id !== id);
    });
  };

  const clearAll = () => {
    if (running) return;
    setItems((current) => {
      current.forEach((item) => {
        URL.revokeObjectURL(item.previewUrl);
        if (item.outputUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(item.outputUrl);
        }
      });
      return [];
    });
  };

  const addMaskPoint = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!editingItem) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const point = {
      x: ((event.clientX - bounds.left) / bounds.width) * 100,
      y: ((event.clientY - bounds.top) / bounds.height) * 100,
      size: (brushSize / Math.max(1, bounds.width)) * 100,
    };
    const previous = lastMaskPointRef.current;
    const points: MaskPoint[] = [];
    if (!previous) {
      points.push(point);
    } else {
      const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
      const steps = Math.max(1, Math.ceil(distance / Math.max(0.4, point.size / 4)));
      for (let index = 1; index <= steps; index += 1) {
        const ratio = index / steps;
        points.push({
          x: previous.x + (point.x - previous.x) * ratio,
          y: previous.y + (point.y - previous.y) * ratio,
          size: point.size,
        });
      }
    }
    lastMaskPointRef.current = point;
    setItems((current) =>
      current.map((item) =>
        item.id === editingItem.id
          ? { ...item, mask: [...item.mask, ...points] }
          : item,
      ),
    );
  };

  const openMaskEditor = (item: BatchImageItem) => {
    setEditingId(item.id);
    setMaskEditorOpen(true);
  };

  const uploadSource = async (item: BatchImageItem) => {
    updateItem(item.id, { status: "uploading", error: undefined });
    try {
      return await uploadUpscaylImage(item.file, user?.uuid || "anonymous");
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "authentication_required"
      ) {
        throw error;
      }
      throw new Error("upload_failed");
    }
  };

  const pollGeneration = async (generationId: string) => {
    for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, POLL_INTERVAL_MS));
      const controller = new AbortController();
      const timeoutId = window.setTimeout(
        () => controller.abort(),
        STATUS_REQUEST_TIMEOUT_MS,
      );
      try {
        const response = await fetch(
          `${statusEndpoint}?generation_id=${encodeURIComponent(generationId)}`,
          { cache: "no-store", signal: controller.signal },
        );
        const payload = await readJson(response);

        if (response.status === 401) {
          throw new UpscaylClientError("authentication_required");
        }
        if (payload.status === "completed" && payload.image) {
          return payload.image;
        }
        if (
          payload.status === "failed" ||
          (payload.confirmed_failure && payload.success === false)
        ) {
          throw new UpscaylClientError(
            payload.error || payload.code || "generation_failed",
            true,
          );
        }
        if (!response.ok && response.status < 500) {
          throw new UpscaylClientError(payload.error || "status_failed");
        }
      } catch (error) {
        if (error instanceof UpscaylClientError) throw error;
        // Timeouts, disconnects, invalid responses and transient 5xx results
        // keep polling the same generation ID without creating another debit.
      } finally {
        window.clearTimeout(timeoutId);
      }
    }
    throw new UpscaylClientError("status_failed");
  };

  const processProviderItem = async (
    item: BatchImageItem,
    batchId: string | undefined,
    batchIndex: number,
  ) => {
    const sourceUrl = await uploadSource(item);
    updateItem(item.id, { status: "queued" });

    const response = await moderatedGenerationFetch(generationEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image_url: sourceUrl,
        client_request_id: item.clientRequestId,
        ...(!isRemovalTool ? { scale, face_enhance: faceEnhance } : {}),
        ...(batchId ? { batch_id: batchId, batch_index: batchIndex } : {}),
      }),
    });
    const payload = await readJson(response);

    if (response.status === 401) throw new Error("authentication_required");
    if (response.status === 402) throw new Error("insufficient_credits");
    if (response.status === 429) throw new Error("concurrency_limit");
    if (
      (!response.ok && payload.status !== "processing") ||
      !payload.generation_id
    ) {
      throw new UpscaylClientError(
        payload.error || payload.code || "generation_failed",
        payload.confirmed_failure === true,
      );
    }

    updateItem(item.id, {
      status: "processing",
      generationId: payload.generation_id,
      requestedScale: isRemovalTool ? undefined : scale,
    });
    const outputUrl =
      payload.status === "completed" && payload.image
        ? payload.image
        : await pollGeneration(payload.generation_id);
    updateItem(item.id, {
      status: "completed",
      outputUrl,
      error: undefined,
      requestedScale: isRemovalTool ? undefined : scale,
      confirmedFailure: false,
    });
  };

  const processItem = async (
    item: BatchImageItem,
    batchId: string | undefined,
    batchIndex: number,
  ) => {
    try {
      if (isRemovalTool && !isPaidUser) {
        console.info("[BrowserRemovalRouting] route selected", {
          tool: toolMode,
          route: "browser",
          authenticated: Boolean(user),
          clientRequestId: item.clientRequestId,
        });
        updateItem(item.id, { status: "processing", error: undefined });
        try {
          const result = isBackgroundRemover
            ? await removeBackgroundInBrowser(item.file, 2)
            : await cleanUpImageInBrowser(
                item.file,
                await createMaskDataUrl(item.file, item.mask),
                "watermark_removal",
                2,
              );
          const outputUrl = URL.createObjectURL(result);
          updateItem(item.id, {
            status: "completed",
            outputUrl,
            generationId: undefined,
            error: undefined,
            confirmedFailure: false,
          });
          console.info("[BrowserRemovalRouting] browser route completed", {
            tool: toolMode,
            clientRequestId: item.clientRequestId,
            outputBytes: result.size,
          });
          return;
        } catch (localError) {
          console.warn(
            "[BrowserRemovalRouting] browser route exhausted",
            {
              tool: toolMode,
              authenticated: Boolean(user),
              clientRequestId: item.clientRequestId,
              error:
                localError instanceof Error
                  ? localError.message.slice(0, 240)
                  : "local_processing_failed",
            },
          );
          if (!user) throw new Error("authentication_required");
        }
      } else if (isRemovalTool) {
        console.info("[BrowserRemovalRouting] route selected", {
          tool: toolMode,
          route: "replicate",
          authenticated: true,
          clientRequestId: item.clientRequestId,
        });
      }

      await processProviderItem(item, batchId, batchIndex);
    } catch (error) {
      const code = error instanceof Error ? error.message : "generation_failed";
      updateItem(item.id, {
        status: "failed",
        confirmedFailure:
          error instanceof UpscaylClientError && error.confirmedFailure,
        error:
          code === "authentication_required"
            ? content.authentication_required
            : code === "insufficient_credits"
              ? content.insufficient_credits
              : code === "concurrency_limit"
                ? content.concurrency_limit
                : code === "upload_failed"
                  ? content.upload_failed
                  : code === "status_failed"
                    ? content.status_failed_message
                    : content.generation_failed,
      });
      if (code === "authentication_required") setShowSignModal(true);
      if (code === "insufficient_credits") setShowPricingModal(true);
    }
  };

  const startBatch = async (targets?: BatchImageItem[]) => {
    if (isPlanLoading) return;
    if (!isRemovalTool && !user) {
      setShowSignModal(true);
      toast.error(content.authentication_required);
      return;
    }

    const workItems =
      targets ||
      items.filter((item) => item.status === "ready" || item.status === "failed");
    if (!workItems.length || running) return;

    if (isWatermarkRemover && !isPaidUser) {
      const unmasked = workItems.find((item) => item.mask.length === 0);
      if (unmasked) {
        toast.error(
          content.mask_required || "Mark the watermark area before processing.",
        );
        openMaskEditor(unmasked);
        return;
      }
    }

    const requiredCredits = workItems.length * CREDITS_PER_IMAGE;
    if (
      (!isRemovalTool || isPaidUser) &&
      typeof user?.credits?.left_credits === "number" &&
      user.credits.left_credits < requiredCredits
    ) {
      toast.error(content.insufficient_credits);
      setShowPricingModal(true);
      return;
    }

    setRunning(true);
    const ids = new Set(workItems.map((item) => item.id));
    setItems((current) =>
      current.map((item) =>
        ids.has(item.id)
          ? {
              ...item,
              status: "queued",
              error: undefined,
              outputUrl: (() => {
                if (item.outputUrl?.startsWith("blob:")) {
                  URL.revokeObjectURL(item.outputUrl);
                }
                return undefined;
              })(),
            }
          : item,
      ),
    );

    try {
      let batchId: string | undefined;
      if (workItems.length > 1 && user && (!isRemovalTool || isPaidUser)) {
        const batchResponse = await fetch("/api/generate-batch", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...videoBrowserSignalHeaders() },
          body: JSON.stringify({
            prompt: isBackgroundRemover
              ? "Remove image background"
              : isWatermarkRemover
                ? "Remove image watermark"
                : "Upscale image",
            mode: isBackgroundRemover
              ? "background_remove"
              : isWatermarkRemover
                ? "watermark_remove"
                : "upscale",
            aspect_ratio: "auto",
            output_count: workItems.length,
          }),
        });
        const batchPayload = await readJson(batchResponse);
        if (
          !batchResponse.ok ||
          !batchPayload.success ||
          !batchPayload.batch_id
        ) {
          throw new UpscaylClientError(
            batchPayload.error || "batch_creation_failed",
          );
        }
        batchId = batchPayload.batch_id;
      }

      await runWithConcurrency(
        workItems,
        PROCESS_CONCURRENCY,
        (item, index) => processItem(item, batchId, index + 1),
      );
    } catch (error) {
      const code = error instanceof Error ? error.message : "generation_failed";
      const message =
        code === "authentication_required"
          ? content.authentication_required
          : code === "insufficient_credits"
            ? content.insufficient_credits
            : content.generation_failed;
      setItems((current) =>
        current.map((item) =>
          ids.has(item.id)
            ? { ...item, status: "failed", error: message }
            : item,
        ),
      );
      if (code === "authentication_required") setShowSignModal(true);
      if (code === "insufficient_credits") setShowPricingModal(true);
      toast.error(message);
    } finally {
      const userResponse = user
        ? await fetch("/api/get-user-info", {
            method: "POST",
          }).catch(() => undefined)
        : undefined;
      if (userResponse?.ok) {
        const payload = (await userResponse.json().catch(() => ({}))) as {
          code?: number;
          data?: typeof user;
        };
        if (payload.code === 0 && payload.data) setUser(payload.data);
      }
      setRunning(false);
    }
  };

  const retryItem = (item: BatchImageItem) => {
    if (running) return;
    if (item.generationId && !item.confirmedFailure) {
      setRunning(true);
      updateItem(item.id, {
        status: "processing",
        error: undefined,
      });
      void (async () => {
        try {
          const outputUrl = await pollGeneration(item.generationId!);
          updateItem(item.id, {
            status: "completed",
            outputUrl,
            error: undefined,
            confirmedFailure: false,
          });
        } catch (error) {
          updateItem(item.id, {
            status: "failed",
            error:
              error instanceof UpscaylClientError && error.confirmedFailure
                ? content.generation_failed
                : content.status_failed_message,
            confirmedFailure:
              error instanceof UpscaylClientError && error.confirmedFailure,
          });
        } finally {
          setRunning(false);
        }
      })();
      return;
    }

    const retried = {
      ...item,
      status: "ready" as const,
      error: undefined,
      outputUrl: undefined,
      generationId: undefined,
      confirmedFailure: false,
      clientRequestId: uniqueId("request"),
    };
    setItems((current) =>
      current.map((candidate) => (candidate.id === item.id ? retried : candidate)),
    );
    void startBatch([retried]);
  };

  const recordDownload = async (generationId?: string) => {
    if (!generationId) return;
    await fetch(downloadEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ generation_id: generationId }),
    }).catch(() => undefined);
  };

  const downloadItem = async (item: BatchImageItem) => {
    if (!item.outputUrl) return;
    try {
      await downloadPhoto(
        item.outputUrl,
        `affinitystudio-${
          isBackgroundRemover
            ? "background-removed"
            : isWatermarkRemover
              ? "watermark-removed"
              : "upscayl"
        }-${item.file.name.replace(/\.[^.]+$/, "")}.png`,
      );
      void recordDownload(item.generationId);
    } catch {
      toast.error(content.download_failed);
    }
  };

  const completedItems = useMemo(
    () => items.filter((item) => item.status === "completed" && item.outputUrl),
    [items],
  );
  const pendingItems = items.filter(
    (item) =>
      item.status === "uploading" ||
      item.status === "queued" ||
      item.status === "processing",
  ).length;
  const estimatedCredits =
    isRemovalTool && !isPaidUser
      ? 0
      : items.filter(
          (item) => item.status === "ready" || item.status === "failed",
        ).length * CREDITS_PER_IMAGE;

  const handleDownloadAll = async () => {
    for (const item of completedItems) {
      await downloadItem(item);
    }
  };

  return (
    <div className="overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#07100e] shadow-[0_28px_100px_rgba(0,0,0,0.45)]">
      <div className="grid min-h-[34rem] lg:grid-cols-[0.93fr_1.07fr]">
        <div className="border-b border-white/10 p-4 sm:p-6 lg:border-b-0 lg:border-r lg:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-lg font-extrabold text-white">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-400/15 text-emerald-300">
                  <Images className="h-5 w-5" />
                </span>
                <span>{content.upload_title}</span>
              </div>
              <p className="mt-2 max-w-xl text-sm leading-6 text-slate-400">
                {content.upload_description}
              </p>
            </div>
            {items.length > 0 && (
              <button
                type="button"
                disabled={running}
                onClick={clearAll}
                className="shrink-0 text-xs font-semibold text-slate-500 transition hover:text-white disabled:opacity-40"
              >
                <span>{content.clear_all}</span>
              </button>
            )}
          </div>

          <input
            ref={inputRef}
            data-testid={`${toolMode}-file-input`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            onChange={handleFiles}
          />

          <div
            onDragEnter={(event) => {
              event.preventDefault();
              if (!running) setDragging(true);
            }}
            onDragOver={(event) => event.preventDefault()}
            onDragLeave={(event) => {
              event.preventDefault();
              if (event.currentTarget === event.target) setDragging(false);
            }}
            onDrop={handleDrop}
            className={cn(
              "mt-5 rounded-2xl border border-dashed px-5 py-8 text-center transition sm:py-10",
              dragging
                ? "border-emerald-300 bg-emerald-400/10"
                : "border-white/15 bg-white/[0.025] hover:border-emerald-300/50 hover:bg-white/[0.04]",
            )}
          >
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white/[0.06] text-emerald-300">
              <Upload className="h-6 w-6" />
            </span>
            <p className="mt-4 font-bold text-white">{content.drop_title}</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              {content.drop_hint}
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={running || items.length >= MAX_BATCH_IMAGES}
              onClick={() => inputRef.current?.click()}
              className="mt-4 h-9 rounded-xl border-white/15 bg-white/[0.04] text-white hover:bg-white/10 hover:text-white"
            >
              <Plus className="h-4 w-4" />
              {content.add_images}
            </Button>
          </div>

          {items.length > 0 && (
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>
                  {content.selected_count.replace("{count}", String(items.length))}
                </span>
                <span>{content.max_batch}</span>
              </div>
              <div className="grid max-h-[18rem] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-white/10 bg-black"
                  >
                    <img
                      src={item.previewUrl}
                      alt={item.file.name}
                      className="h-full w-full object-cover"
                    />
                    {isWatermarkRemover && !isPaidUser && !running && (
                      <button
                        type="button"
                        onClick={() => openMaskEditor(item)}
                        className={cn(
                          "absolute left-1.5 top-1.5 flex h-7 items-center gap-1 rounded-full px-2 text-[10px] font-bold text-white backdrop-blur transition",
                          item.mask.length
                            ? "bg-emerald-500/90 hover:bg-emerald-400"
                            : "bg-black/75 hover:bg-white/20",
                        )}
                      >
                        <Brush className="h-3 w-3" />
                        <span>{item.mask.length
                          ? content.edit_mask || "Edit"
                          : content.mark_watermark || "Mark"}</span>
                      </button>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-2 pb-2 pt-7">
                      <div className="flex items-center gap-1.5">
                        {item.status === "completed" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                        ) : item.status === "failed" ? (
                          <AlertCircle className="h-3.5 w-3.5 text-rose-300" />
                        ) : item.status !== "ready" ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-300" />
                        ) : null}
                        <span className="truncate text-[11px] font-semibold text-white">
                          {statusLabel(item.status, content)}
                        </span>
                      </div>
                    </div>
                    {!running && (
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        aria-label={content.remove}
                        className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/70 text-white opacity-90 backdrop-blur transition hover:bg-rose-500 sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {!isRemovalTool && (
            <div className="mt-5 rounded-2xl border border-white/10 bg-black/20 p-4">
              <div className="flex flex-col items-stretch gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-sm font-bold text-white">
                    {content.scale_title}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    {content.scale_description}
                  </p>
                </div>
                <div className="grid shrink-0 grid-cols-4 gap-1 rounded-xl bg-black/35 p-1 sm:flex">
                  {([2, 4, 6, 8] as UpscaleScale[]).map((value) => (
                    <button
                      key={value}
                      type="button"
                      disabled={running}
                      onClick={() => setScale(value)}
                      className={cn(
                        "h-8 min-w-10 rounded-lg px-2 text-xs font-black transition disabled:opacity-50",
                        scale === value
                          ? "bg-emerald-400 text-[#04110d] shadow-[0_6px_20px_rgba(52,211,153,0.25)]"
                          : "text-slate-400 hover:bg-white/[0.06] hover:text-white",
                      )}
                    >
                      <span>{value}×</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="my-4 h-px bg-white/10" />

              <div className="flex items-center justify-between gap-5">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 text-emerald-300">
                    <UserRoundCheck className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-white">
                      {content.face_enhance}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      {content.face_description}
                    </p>
                  </div>
                </div>
                <Switch
                  checked={faceEnhance}
                  disabled={running}
                  onCheckedChange={setFaceEnhance}
                  aria-label={content.face_enhance}
                  className="data-[state=checked]:bg-emerald-400 data-[state=unchecked]:bg-white/15"
                />
              </div>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between gap-4">
            <p className="text-xs font-semibold text-slate-500">
              {content.credits_estimate}:{" "}
              <span className="text-slate-200">
                {estimatedCredits} {content.credits_unit}
              </span>
            </p>
            <Button
              type="button"
              disabled={
                running ||
                isPlanLoading ||
                !generationEnabled ||
                !items.some(
                  (item) => item.status === "ready" || item.status === "failed",
                )
              }
              onClick={() => void startBatch()}
              className="h-11 rounded-xl bg-emerald-400 px-6 font-black text-[#04110d] shadow-[0_12px_30px_rgba(52,211,153,0.2)] hover:bg-emerald-300"
            >
              {running ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {running ? content.generating : content.generate}
            </Button>
          </div>
        </div>

        <div className="bg-[radial-gradient(circle_at_top_right,rgba(16,185,129,0.10),transparent_42%)] p-4 sm:p-6 lg:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-lg font-extrabold text-white">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-400/15 text-emerald-300">
                  <Sparkles className="h-5 w-5" />
                </span>
                <span>{content.results_title}</span>
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                {content.results_description}
              </p>
            </div>
            {completedItems.length > 1 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void handleDownloadAll()}
                className="shrink-0 rounded-xl border-white/15 bg-white/[0.04] text-white hover:bg-white/10 hover:text-white"
              >
                <Download className="h-4 w-4" />
                {content.download_all}
              </Button>
            )}
          </div>

          {items.length === 0 ? (
            <div className="mt-5 grid min-h-[27rem] place-items-center rounded-2xl border border-dashed border-white/10 bg-black/15 p-8 text-center">
              <div>
                <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-white/10 bg-white/[0.035] text-slate-600">
                  <Images className="h-7 w-7" />
                </span>
                <p className="mx-auto mt-4 max-w-xs text-sm leading-6 text-slate-500">
                  {content.empty_results}
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="overflow-hidden rounded-2xl border border-white/10 bg-black/30"
                  >
                    <div className="relative aspect-[4/3] overflow-hidden bg-black">
                      <RetryImage
                        src={item.outputUrl || item.previewUrl}
                        alt={item.file.name}
                        className={cn(
                          "h-full w-full object-contain transition",
                          !item.outputUrl && item.status !== "failed"
                            ? "opacity-30 blur-[1px]"
                            : "",
                        )}
                      />
                      {item.status !== "completed" && (
                        <div className="absolute inset-0 grid place-items-center bg-black/30 p-4 text-center backdrop-blur-[1px]">
                          {item.status === "failed" ? (
                            <div>
                              <AlertCircle className="mx-auto h-7 w-7 text-rose-300" />
                              <p className="mt-2 text-xs leading-5 text-rose-100">
                                {item.error || content.generation_failed}
                              </p>
                            </div>
                          ) : item.status === "ready" ? (
                            <span className="rounded-full bg-black/60 px-3 py-1.5 text-xs font-semibold text-slate-300">
                              {content.status_ready}
                            </span>
                          ) : (
                            <div>
                              <Loader2 className="mx-auto h-7 w-7 animate-spin text-emerald-300" />
                              <p className="mt-2 text-xs font-semibold text-slate-200">
                                {statusLabel(item.status, content)}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 p-3">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-white">
                          {item.file.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {item.status === "completed"
                            ? isRemovalTool
                              ? content.status_completed
                              : `${item.requestedScale || scale}× · ${content.status_completed}`
                            : statusLabel(item.status, content)}
                        </p>
                      </div>
                      {item.status === "completed" && item.outputUrl ? (
                        <button
                          type="button"
                          onClick={() => void downloadItem(item)}
                          aria-label={content.download}
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-emerald-400 text-[#04110d] transition hover:bg-emerald-300"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                      ) : isWatermarkRemover &&
                        !isPaidUser &&
                        item.status === "ready" ? (
                        <button
                          type="button"
                          disabled={running}
                          onClick={() => openMaskEditor(item)}
                          aria-label={content.mark_watermark || "Mark watermark"}
                          className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-bold text-white transition hover:bg-white/15 disabled:opacity-40"
                        >
                          <Brush className="h-4 w-4" />
                          <span>{item.mask.length
                            ? content.edit_mask || "Edit mask"
                            : content.mark_watermark || "Mark watermark"}</span>
                        </button>
                      ) : item.status === "failed" ? (
                        <button
                          type="button"
                          disabled={running}
                          onClick={() => retryItem(item)}
                          aria-label={content.retry}
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10 text-white transition hover:bg-white/15 disabled:opacity-40"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>

              {(completedItems.length > 0 || pendingItems > 0) && (
                <p className="mt-4 text-center text-xs font-semibold text-slate-500">
                  {content.completed_summary
                    .replace("{completed}", String(completedItems.length))
                    .replace("{total}", String(items.length))}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <Dialog open={maskEditorOpen && Boolean(editingItem)} onOpenChange={setMaskEditorOpen}>
        <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto border-white/10 bg-[#07100e] text-white">
          <DialogHeader>
            <DialogTitle>
              {content.mark_watermark || "Mark the watermark"}
            </DialogTitle>
            <DialogDescription className="text-slate-400">
              {content.mark_watermark_description ||
                "Paint over the watermark. Only the painted area will be repaired in your browser."}
            </DialogDescription>
          </DialogHeader>

          {editingItem && (
            <div className="space-y-4">
              <div className="flex max-h-[58dvh] justify-center overflow-auto rounded-2xl border border-white/10 bg-black p-2">
                <div
                  className="relative inline-block max-w-full touch-none select-none overflow-hidden rounded-xl"
                  onPointerDown={(event) => {
                    drawingRef.current = true;
                    lastMaskPointRef.current = null;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    addMaskPoint(event);
                  }}
                  onPointerMove={(event) => {
                    if (drawingRef.current) addMaskPoint(event);
                  }}
                  onPointerUp={(event) => {
                    drawingRef.current = false;
                    lastMaskPointRef.current = null;
                    event.currentTarget.releasePointerCapture(event.pointerId);
                  }}
                  onPointerCancel={() => {
                    drawingRef.current = false;
                    lastMaskPointRef.current = null;
                  }}
                >
                  <img
                    src={editingItem.previewUrl}
                    alt={editingItem.file.name}
                    draggable={false}
                    className="block max-h-[54dvh] max-w-full object-contain"
                  />
                  <div className="pointer-events-none absolute inset-0 overflow-hidden">
                    {editingItem.mask.map((point, index) => (
                      <span
                        key={`${index}-${point.x}-${point.y}`}
                        className="absolute aspect-square rounded-full bg-rose-500/55 ring-1 ring-white/50"
                        style={{
                          left: `${point.x}%`,
                          top: `${point.y}%`,
                          width: `${point.size}%`,
                          transform: "translate(-50%, -50%)",
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.035] p-3 sm:flex-row sm:items-center">
                <label className="flex min-w-0 flex-1 items-center gap-3 text-xs font-bold text-slate-300">
                  <span className="shrink-0">
                    {content.brush_size || "Brush size"}
                  </span>
                  <input
                    type="range"
                    min="18"
                    max="88"
                    value={brushSize}
                    onChange={(event) => setBrushSize(Number(event.target.value))}
                    className="min-w-0 flex-1 accent-emerald-400"
                  />
                </label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!editingItem.mask.length}
                    onClick={() =>
                      updateItem(editingItem.id, {
                        mask: editingItem.mask.slice(0, -1),
                      })
                    }
                    className="border-white/15 bg-white/[0.04] text-white hover:bg-white/10 hover:text-white"
                  >
                    <Undo2 className="h-4 w-4" />
                    {content.undo_mask || "Undo"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!editingItem.mask.length}
                    onClick={() => updateItem(editingItem.id, { mask: [] })}
                    className="border-white/15 bg-white/[0.04] text-white hover:bg-rose-500/20 hover:text-white"
                  >
                    <Trash2 className="h-4 w-4" />
                    {content.clear_mask || "Clear"}
                  </Button>
                </div>
              </div>

              <Button
                type="button"
                disabled={!editingItem.mask.length}
                onClick={() => setMaskEditorOpen(false)}
                className="h-11 w-full bg-emerald-400 font-black text-[#04110d] hover:bg-emerald-300"
              >
                <CheckCircle2 className="h-4 w-4" />
                {content.save_mask || "Use this mask"}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
