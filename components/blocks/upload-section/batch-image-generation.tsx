"use client";
import { isSelectedImageModel, selectedImageEndpoints } from "@/lib/selected-image/catalog";
import { RetryImage } from "@/components/ui/retry-image";
import { fetchAssetUpload } from "@/lib/asset-upload-fetch";
import { moderatedGenerationFetch } from '@/lib/moderated-generation-fetch';
import { videoBrowserSignalHeaders } from '@/lib/video-browser-signal-headers';

import { useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  Loader2,
  Maximize2,
  MoreHorizontal,
  RefreshCw,
  RotateCcw,
  Zap,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";

import { useAppContext } from "@/contexts/app";
import downloadPhoto from "@/utils/downloadPhoto";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export const BATCH_PROVIDER_ROUTES = [
  "/api/generate",
  "/api/generate-grsai",
  "/api/generate-image",
  "/api/qwen-image/generate",
  "/api/seedream-5-flash/generate",
] as const;

export type BatchGenerationItem = {
  id: string;
  batchIndex: number;
  status: "queued" | "generating" | "completed" | "failed";
  generationId?: string;
  imageUrl?: string;
  error?: string;
  failureConfirmed?: boolean;
  clientRequestId?: string;
};

type BatchSubmissionSummary = {
  completed: number;
  failed: number;
  errors: string[];
  handedOff?: boolean;
  taskIds?: string[];
};

type BatchRequestData = {
  prompt: string;
  mode: "edit" | "t2i";
  aspect_ratio?: string;
  imageUrls?: string[];
  [key: string]: unknown;
};

class BatchGenerationError extends Error {
  code: string;
  confirmedFailure: boolean;

  constructor(code: string, confirmedFailure = false, message?: string) {
    super(message || code);
    this.name = "BatchGenerationError";
    this.code = code;
    this.confirmedFailure = confirmedFailure;
  }
}

const TERMINAL_STATUS_CODES = new Set([
  "authentication_required",
  "forbidden",
  "record_not_found",
  "invalid_batch",
  "invalid_batch_index",
]);

const API_ERROR_CODES = new Set([
  "prompt_required",
  "upload_failed",
  "invalid_image_count",
  "invalid_image_data",
  "insufficient_credits",
  "daily_limit_exceeded",
  "generation_failed",
  "generation_record_unavailable",
  "batch_creation_failed",
  "prompt_too_long_for_image_model",
  "prompt_nsfw_not_supported",
  "edit_image_required",
  "too_many_images",
]);

function normalizeProviderError(errorCode?: string, rawMessage?: string) {
  const normalized = `${errorCode || ""} ${rawMessage || ""}`.toLowerCase();
  if (normalized.includes("timeout")) return "generation_timeout_refunded";
  if (
    normalized.includes("prohibited_content") ||
    normalized.includes("violate our policies") ||
    normalized.includes("policy")
  ) {
    return "generation_policy_refunded";
  }
  if (
    normalized.includes("format is incorrect") ||
    normalized.includes("image format")
  ) {
    return "generation_image_format_refunded";
  }
  if (
    errorCode === "generation_timeout_refunded" ||
    errorCode === "generation_policy_refunded" ||
    errorCode === "generation_image_format_refunded" ||
    errorCode === "generation_failed_refunded"
  ) {
    return errorCode;
  }
  return "generation_failed_refunded";
}

async function readJsonResponse(response: Response) {
  try {
    return await response.json();
  } catch {
    throw new Error(`non_json_response_${response.status}`);
  }
}

export function useBatchImageGeneration({
  generateEndpoint,
  taskStatusEndpoint,
  handoffAfterSubmission = false,
}: {
  generateEndpoint: (typeof BATCH_PROVIDER_ROUTES)[number];
  taskStatusEndpoint:
    | "/api/task-status"
    | "/api/task-status-grsai"
    | "/api/image-generation-status"
    | "/api/qwen-image/status"
    | "/api/seedream-5-flash/status";
  handoffAfterSubmission?: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const { setShowPricingModal, setShowSignModal } = useAppContext();
  const [outputCount, setOutputCount] = useState(1);
  const [batchItems, setBatchItems] = useState<BatchGenerationItem[]>([]);
  const [isBatchBusy, setIsBatchBusy] = useState(false);
  const [isBatchDownloading, setIsBatchDownloading] = useState(false);
  const [previewBatchItem, setPreviewBatchItem] =
    useState<BatchGenerationItem | null>(null);
  const lastBatchRequestRef = useRef<(BatchRequestData & { batch_id: string }) | undefined>(undefined);

  const showInsufficientCreditsPaywall = () => {
    if (process.env.NEXT_PUBLIC_USE_PRICING_MODAL === "true") {
      toast.dismiss();
      setShowPricingModal(true);
      return;
    }
    toast.error(<span>{t("upload.paywall_title")}</span>);
    window.setTimeout(() => {
      window.location.href = `/${locale}/pricing?from=insufficient_credits`;
    }, 500);
  };

  const getBatchItemErrorMessage = (errorCode?: string) => {
    if (!errorCode) return t("upload.batch_item_failed");
    if (errorCode === "image_size_invalid") return t("upload.file_size_error");
    if (errorCode === "invalid_image_data") return t("upload.file_type_error");
    if (errorCode === "authentication_required" || errorCode === "forbidden") {
      return t("upload.login_required");
    }
    if (errorCode === "batch_status_unavailable") {
      return t("upload.batch_status_unavailable");
    }
    if (errorCode === "generation_result_unavailable") {
      return t("upload.batch_item_failed");
    }
    if (API_ERROR_CODES.has(errorCode)) {
      return t(`upload.api_errors.${errorCode}`);
    }
    if (
      errorCode === "generation_timeout_refunded" ||
      errorCode === "generation_policy_refunded" ||
      errorCode === "generation_image_format_refunded" ||
      errorCode === "generation_failed_refunded"
    ) {
      return t(`upload.failure_preview.messages.${errorCode}`);
    }
    return t("upload.batch_item_failed");
  };

  const pollBatchTaskStatus = async (
    generationId: string,
    statusEndpoint: string = taskStatusEndpoint
  ): Promise<string> => {
    // Covers the full GRS-AI retry + KIE fallback chain without claiming a refund locally.
    const maxAttempts = 1800;
    for (let attempts = 0; attempts < maxAttempts; attempts += 1) {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(
          `${statusEndpoint}?generation_id=${generationId}`,
          { signal: controller.signal }
        );
        const data = await readJsonResponse(response);
        if (!response.ok || !data.success) {
          const errorCode = data.error || `status_http_${response.status}`;
          if (TERMINAL_STATUS_CODES.has(errorCode)) {
            throw new BatchGenerationError(errorCode);
          }
          throw new Error(errorCode);
        }
        if (data.data?.status === "completed") {
          if (!data.data.generated_image_url) {
            throw new BatchGenerationError("generation_result_unavailable");
          }
          return data.data.generated_image_url;
        }
        if (data.data?.status === "failed") {
          throw new BatchGenerationError(
            normalizeProviderError(
              data.data.error_code,
              data.data.error_message
            ),
            true
          );
        }
      } catch (error) {
        if (error instanceof BatchGenerationError) throw error;
        if (attempts === maxAttempts - 1) {
          throw new BatchGenerationError("batch_status_unavailable");
        }
      } finally {
        window.clearTimeout(timeoutId);
      }
      await new Promise((resolve) => window.setTimeout(resolve, 2000));
    }
    throw new BatchGenerationError("batch_status_unavailable");
  };

  const submitBatchItems = async (
    items: BatchGenerationItem[],
    requestData: BatchRequestData & { batch_id: string },
    options: { forceCreate?: boolean } = {}
  ): Promise<BatchSubmissionSummary> => {
    const endpoints = isSelectedImageModel(requestData.model) ? selectedImageEndpoints(requestData.model) : { generate: generateEndpoint, status: taskStatusEndpoint };
    let cursor = 0;
    const pollQueue: Array<{
      item: BatchGenerationItem;
      generationId: string;
    }> = [];
    const creationErrors: string[] = [];
    const update = (id: string, patch: Partial<BatchGenerationItem>) =>
      setBatchItems((current) =>
        current.map((item) => (item.id === id ? { ...item, ...patch } : item))
      );

    const creationWorker = async () => {
      while (cursor < items.length) {
        const item = items[cursor++];
        const reuseExisting = Boolean(
          item.generationId && !item.failureConfirmed && !options.forceCreate
        );
        const clientRequestId = item.clientRequestId && !item.failureConfirmed && !options.forceCreate
          ? item.clientRequestId : crypto.randomUUID();
        update(item.id, {
          clientRequestId,
          status: "generating",
          imageUrl: options.forceCreate ? undefined : item.imageUrl,
          generationId: reuseExisting ? item.generationId : undefined,
          error: undefined,
          failureConfirmed: false,
        });

        if (reuseExisting && item.generationId) {
          pollQueue.push({ item, generationId: item.generationId });
          continue;
        }

        try {
          const response = await moderatedGenerationFetch(endpoints.generate, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...requestData,
              batch_index: item.batchIndex,
              client_request_id: clientRequestId,
            }),
          });
          const result = await readJsonResponse(response);
          if (!response.ok || !result.success || !result.generation_id) {
            throw new BatchGenerationError(
              result.error || "generation_failed",
              response.status >= 400 && response.status < 500
            );
          }
          update(item.id, {
            generationId: result.generation_id,
            failureConfirmed: false,
          });
          pollQueue.push({
            item: {
              ...item,
              generationId: result.generation_id,
              failureConfirmed: false,
            },
            generationId: result.generation_id,
          });
        } catch (error) {
          const errorCode =
            error instanceof BatchGenerationError
              ? error.code
              : "batch_status_unavailable";
          creationErrors.push(errorCode);
          update(item.id, {
            status: "failed",
            error: errorCode,
            failureConfirmed: error instanceof BatchGenerationError && error.confirmedFailure,
          });
        }
      }
    };

    await Promise.all([creationWorker(), creationWorker()]);

    if (handoffAfterSubmission && pollQueue.length > 0) {
      return {
        completed: 0,
        failed: creationErrors.length,
        errors: creationErrors,
        handedOff: true,
        taskIds: pollQueue.map(({ generationId }) => generationId),
      };
    }

    let completed = 0;
    let failed = creationErrors.length;
    const pollingErrors: string[] = [];
    await Promise.all(
      pollQueue.map(async ({ item, generationId }) => {
        try {
          const imageUrl = await pollBatchTaskStatus(generationId, endpoints.status);
          completed += 1;
          update(item.id, {
            status: "completed",
            generationId,
            imageUrl,
            error: undefined,
            failureConfirmed: false,
          });
        } catch (error) {
          const errorCode =
            error instanceof BatchGenerationError
              ? error.code
              : "batch_status_unavailable";
          const confirmedFailure =
            error instanceof BatchGenerationError && error.confirmedFailure;
          failed += 1;
          pollingErrors.push(errorCode);
          update(item.id, {
            status: "failed",
            generationId,
            error: errorCode,
            failureConfirmed: confirmedFailure,
          });
        }
      })
    );

    return {
      completed,
      failed,
      errors: [...creationErrors, ...pollingErrors],
      taskIds: pollQueue.map(({ generationId }) => generationId),
    };
  };

  const finishBatchSubmission = (summary: BatchSubmissionSummary) => {
    if (
      summary.errors.includes("authentication_required") ||
      summary.errors.includes("forbidden")
    ) {
      setShowSignModal(true);
      toast.error(<span>{t("upload.login_required")}</span>);
      return;
    }
    if (summary.errors.includes("insufficient_credits")) {
      showInsufficientCreditsPaywall();
      return;
    }
    if (summary.failed > 0) {
      toast.warning(<span>{t("upload.batch_finished")}</span>);
      return;
    }
    toast.success(<span>{t("upload.batch_finished")}</span>);
  };

  const startBatch = async (requestData: BatchRequestData) => {
    setIsBatchBusy(true);
    try {
      const urlOnlyRequest = { ...requestData };
      if (
        urlOnlyRequest.mode === "edit" &&
        Array.isArray(urlOnlyRequest.imageUrls) &&
        urlOnlyRequest.imageUrls.length > 0
      ) {
        const uploadResponse = await fetchAssetUpload("/api/upload-generation-images", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageUrls: urlOnlyRequest.imageUrls }),
        });
        const uploadResult = await readJsonResponse(uploadResponse);
        if (
          !uploadResponse?.ok ||
          !uploadResult.success ||
          !Array.isArray(uploadResult.image_urls)
        ) {
          throw new BatchGenerationError(
            uploadResult.error || "upload_failed"
          );
        }
        urlOnlyRequest.imageUrls = uploadResult.image_urls;
      }

      const batchResponse = await fetch("/api/generate-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...videoBrowserSignalHeaders() },
        body: JSON.stringify({
          prompt: urlOnlyRequest.prompt,
          mode: urlOnlyRequest.mode,
          aspect_ratio: urlOnlyRequest.aspect_ratio,
          output_count: outputCount,
          model: urlOnlyRequest.model,
        }),
      });
      const batchResult = await readJsonResponse(batchResponse);
      if (!batchResponse.ok || !batchResult.success || !batchResult.batch_id) {
        throw new BatchGenerationError(
          batchResult.error || "batch_creation_failed"
        );
      }

      const batchRequestData = {
        ...urlOnlyRequest,
        batch_id: batchResult.batch_id as string,
      };
      const items = Array.from({ length: outputCount }, (_, index) => ({
        id: `${batchResult.batch_id}-${index + 1}`,
        batchIndex: index + 1,
        status: "queued" as const,
      }));
      setBatchItems(items);
      lastBatchRequestRef.current = batchRequestData;
      const summary = await submitBatchItems(items, batchRequestData);
      if (!summary.handedOff) {
        finishBatchSubmission(summary);
      }
      return summary;
    } catch (error) {
      const errorCode =
        error instanceof BatchGenerationError
          ? error.code
          : "batch_status_unavailable";
      if (
        errorCode === "authentication_required" ||
        errorCode === "forbidden"
      ) {
        setShowSignModal(true);
        toast.error(<span>{t("upload.login_required")}</span>);
      } else if (errorCode === "insufficient_credits") {
        showInsufficientCreditsPaywall();
      } else {
        toast.error(<span>{getBatchItemErrorMessage(errorCode)}</span>);
      }
      return { completed: 0, failed: outputCount, errors: [errorCode] };
    } finally {
      setIsBatchBusy(false);
    }
  };

  const retryFailedBatchItems = async () => {
    const retryItems = batchItems.filter((item) => item.status === "failed");
    if (!retryItems.length || !lastBatchRequestRef.current || isBatchBusy) {
      return;
    }
    setIsBatchBusy(true);
    try {
      const summary = await submitBatchItems(
        retryItems,
        lastBatchRequestRef.current
      );
      finishBatchSubmission(summary);
    } finally {
      setIsBatchBusy(false);
    }
  };

  const regenerateBatchItem = async (item: BatchGenerationItem) => {
    if (!lastBatchRequestRef.current || isBatchBusy) return;
    setIsBatchBusy(true);
    try {
      const summary = await submitBatchItems(
        [item],
        lastBatchRequestRef.current,
        { forceCreate: true }
      );
      finishBatchSubmission(summary);
    } finally {
      setIsBatchBusy(false);
    }
  };

  const downloadCompletedBatchImages = async () => {
    const completedItems = batchItems.filter((item) => item.imageUrl);
    if (!completedItems.length || isBatchDownloading) return;
    setIsBatchDownloading(true);
    try {
      for (let index = 0; index < completedItems.length; index += 1) {
        await downloadPhoto(
          completedItems[index].imageUrl!,
          `affinitystudio-batch-${index + 1}.png`
        );
      }
      toast.success(
        <span>
          {t("upload.batch_download_complete", {
            count: completedItems.length,
          })}
        </span>
      );
    } catch {
      toast.error(<span>{t("upload.batch_download_failed")}</span>);
    } finally {
      setIsBatchDownloading(false);
    }
  };

  const renderBatchPreview = () => (
    <div className="rounded-xl border border-border bg-card/80 p-3 sm:p-4">
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <h3 className="text-sm font-semibold text-foreground">
          <span>{t("upload.batch_results")}</span>
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-auto text-xs text-muted-foreground sm:mr-0">
            <span>
              {t("upload.batch_progress", {
                completed: batchItems.filter(
                  (item) => item.status === "completed"
                ).length,
                total: batchItems.length,
              })}
            </span>
          </span>
          {batchItems.some((item) => item.imageUrl) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isBatchDownloading}
              onClick={downloadCompletedBatchImages}
            >
              {isBatchDownloading ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="mr-1.5 h-3.5 w-3.5" />
              )}
              <span>{t("upload.batch_download")}</span>
            </Button>
          )}
          {batchItems.some((item) => item.status === "failed") && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isBatchBusy}
              onClick={retryFailedBatchItems}
            >
              <RotateCcw className="mr-1 h-3.5 w-3.5" />
              <span>{t("upload.batch_retry_failed")}</span>
            </Button>
          )}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 min-[540px]:grid-cols-2">
        {batchItems.map((item, index) => (
          <div
            key={item.id}
            className="group overflow-hidden rounded-lg border border-border bg-background"
          >
            <div className="relative aspect-square bg-muted">
              {item.imageUrl ? (
                <>
                  <button
                    type="button"
                    className="block h-full w-full"
                    onClick={() => setPreviewBatchItem(item)}
                    aria-label={t("upload.batch_view_image")}
                  >
                    <RetryImage manualRetry={false}
                      src={item.imageUrl}
                      alt={`${t("upload.generated_image_title")} ${index + 1}`}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </button>
                  <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    className="absolute right-2 top-2 h-8 w-8 bg-background/90 shadow-sm"
                    onClick={() => setPreviewBatchItem(item)}
                    aria-label={t("upload.batch_view_image")}
                  >
                    <Maximize2 className="h-4 w-4" />
                  </Button>
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-3 bg-black/5 p-3 text-center text-xs text-muted-foreground">
                  {item.status === "failed" ? (
                    <>
                      <AlertTriangle className="h-5 w-5 text-red-500" />
                      <span>{getBatchItemErrorMessage(item.error)}</span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isBatchBusy}
                        onClick={retryFailedBatchItems}
                      >
                        <RotateCcw className="mr-1 h-3.5 w-3.5" />
                        <span>{t("upload.batch_retry_failed")}</span>
                      </Button>
                    </>
                  ) : (
                    <>
                      <Loader2 className="h-9 w-9 animate-spin text-primary" />
                      <span className="rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-primary">
                        <Zap className="mr-1 inline h-3.5 w-3.5" />
                        <span>{t("upload.batch_fast_mode")}</span>
                      </span>
                      <span>{t("upload.batch_item_generating")}</span>
                    </>
                  )}
                </div>
              )}
            </div>
            {item.imageUrl && (
              <div className="grid grid-cols-2 border-t border-border">
                <Button
                  type="button"
                  variant="ghost"
                  className="h-10 rounded-none border-r border-border px-2 text-xs"
                  onClick={() =>
                    downloadPhoto(
                      item.imageUrl!,
                      `affinitystudio-batch-${index + 1}.png`
                    )
                  }
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  <span>{t("upload.batch_download_item")}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-10 rounded-none px-2 text-xs"
                  disabled={isBatchBusy}
                  onClick={() => regenerateBatchItem(item)}
                >
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  <span>{t("upload.batch_regenerate")}</span>
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
      <Dialog
        open={Boolean(previewBatchItem)}
        onOpenChange={(open) => !open && setPreviewBatchItem(null)}
      >
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto p-3 sm:p-5">
          <DialogHeader className="pr-8 text-left">
            <DialogTitle>
              <span>{t("upload.generated_image_title")}</span>
            </DialogTitle>
            <DialogDescription>
              <span>{t("upload.batch_image_actions_hint")}</span>
            </DialogDescription>
          </DialogHeader>
          {previewBatchItem?.imageUrl && (
            <RetryImage
              src={previewBatchItem.imageUrl}
              alt={t("upload.generated_image_title")}
              className="max-h-[68vh] w-full rounded-lg object-contain"
            />
          )}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                previewBatchItem?.imageUrl &&
                downloadPhoto(previewBatchItem.imageUrl, "affinitystudio-batch.png")
              }
            >
              <Download className="mr-1.5 h-4 w-4" />
              <span>{t("upload.batch_download_item")}</span>
            </Button>
            <Button
              type="button"
              disabled={isBatchBusy}
              onClick={() => {
                if (previewBatchItem) {
                  setPreviewBatchItem(null);
                  regenerateBatchItem(previewBatchItem);
                }
              }}
            >
              <RefreshCw className="mr-1.5 h-4 w-4" />
              <span>{t("upload.batch_regenerate")}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled
              title={t("upload.batch_more_actions_soon")}
              aria-label={t("upload.batch_more_actions_soon")}
              className="hidden sm:inline-flex"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );

  return {
    outputCount,
    setOutputCount,
    batchItems,
    isBatchBusy,
    startBatch,
    clearBatch: () => setBatchItems([]),
    renderBatchPreview,
  };
}
