import {
  appendVideoProviderAttemptEvent,
  claimVeoRetryAttempt,
  findVideoTaskById,
  finishVeoRetryAttempt,
  releaseVeoRetryAttempt,
} from "@/models/video-task";
import {
  kieVideoService,
  mapSecondsToSeedanceDuration,
  resolveKieVideoApiFamily,
} from "@/services/kie-video";
import { VideoTask, VideoTaskStatus } from "@/types/video-task";
import { buildSignedKieVeoWebhookUrl } from "@/services/kie-veo-webhook-signing";
import {
  classifyKieVeoFailure,
  isTransientKieVeoFailure,
} from "@/services/kie-veo-failure-classifier";
import { sanitizeProviderText } from "@/services/video-fallback-observability";
import { resolveKieSeedanceRetryDuration } from "@/services/seed-fast-video-fallback-policy";

export const KIE_VEO_RETRY_LIMIT = 2;
const RETRY_MARKER_PREFIX = "[kie-video-auto-retry:";
const LOG_PREFIX = "[KieVideoRetry]";

export class KieVeoRetrySubmissionFailure extends Error {
  readonly failureCode: string;
  readonly failureMessage: string;

  constructor(failureCode: string, failureMessage: string) {
    super(failureMessage);
    this.name = "KieVeoRetrySubmissionFailure";
    this.failureCode = failureCode;
    this.failureMessage = failureMessage;
  }
}

export function getKieVeoRetryFailure(error: unknown) {
  return error instanceof KieVeoRetrySubmissionFailure
    ? {
        code: error.failureCode,
        message: error.failureMessage,
        failureClass: classifyKieVeoFailure(
          error.failureCode,
          error.failureMessage
        ),
      }
    : null;
}

function providerFailure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  const code =
    message.match(/KIE_VIDEO_(?:START|STATUS)_(\d+)/i)?.[1] ||
    message.match(/\b([45]\d{2})\b/)?.[1] ||
    "";
  return {
    code,
    message,
    failureClass: classifyKieVeoFailure(code, message),
  };
}

function markerRetryCount(task: Pick<VideoTask, "error_message">) {
  const match = task.error_message?.match(/\[kie-video-auto-retry:(\d+)\]/);
  return match ? Number(match[1]) || 0 : 0;
}

export function getVeoRetryAttemptCount(
  task: Pick<VideoTask, "error_message" | "veo_retry_attempt_count">
) {
  return Math.max(task.veo_retry_attempt_count || 0, markerRetryCount(task));
}

export const getKieVideoRetryAttemptCount = getVeoRetryAttemptCount;

export { isTransientKieVeoFailure } from "@/services/kie-veo-failure-classifier";

function parseInputImageUrls(task: VideoTask) {
  if (!task.input_image_url) return [];
  try {
    const parsed = JSON.parse(task.input_image_url);
    if (Array.isArray(parsed)) {
      return parsed.filter((url): url is string => typeof url === "string" && /^https?:\/\//i.test(url));
    }
  } catch {
    // Legacy rows store one URL directly.
  }
  return /^https?:\/\//i.test(task.input_image_url) ? [task.input_image_url] : [];
}

function parseDuration(raw: unknown): number | undefined {
  const parsed = Number(String(raw || "8").replace(/s$/i, ""));
  if (!Number.isFinite(parsed)) return undefined;
  if (parsed <= 5) return 4;
  if (parsed <= 7) return 6;
  return 8;
}

function generationType(task: VideoTask, imageUrls: string[]) {
  if (task.generation_type === "text_to_video") return "TEXT_2_VIDEO";
  if (task.generation_type === "reference_to_video") return "REFERENCE_2_VIDEO";
  if (task.generation_type === "image_to_video") {
    return imageUrls.length >= 2
      ? "FIRST_AND_LAST_FRAMES_2_VIDEO"
      : "REFERENCE_2_VIDEO";
  }
  return undefined;
}

function webhookUrl() {
  if (process.env.KIE_VIDEO_WEBHOOK_URL) {
    return buildSignedKieVeoWebhookUrl(process.env.KIE_VIDEO_WEBHOOK_URL);
  }
  const baseUrl = process.env.NGROK_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
  return baseUrl
    ? buildSignedKieVeoWebhookUrl(`${baseUrl}/api/kie-video-webhook`)
    : undefined;
}

export async function submitKieVideoRetryUntilAccepted(input: {
  task: VideoTask;
  failedExternalTaskId: string;
  failureCode: unknown;
  failureMessage: string;
  source: "webhook" | "polling" | "submission";
}): Promise<{
  externalTaskId: string;
  task: VideoTask;
  retryAttempt: number;
  outcome: "submitted" | "already_active" | "stale";
}> {
  const { failureCode, failureMessage, source } = input;
  const failedExternalTaskId = input.failedExternalTaskId.trim();
  const apiFamily = resolveKieVideoApiFamily(input.task.model_type);
  if (!failedExternalTaskId && source !== "submission") {
    throw new Error("missing_failed_external_task_id");
  }
  if (apiFamily !== "kie_veo31" && apiFamily !== "kie_jobs_seedance") {
    throw new Error("unsupported_kie_video_retry_family");
  }
  if (!isTransientKieVeoFailure(failureCode, failureMessage)) {
    throw new Error("non_transient_video_failure");
  }

  const webhook = webhookUrl();
  if (!webhook) throw new Error("missing_kie_webhook_url");

  const inputImageUrls = parseInputImageUrls(input.task);
  if (
    (input.task.generation_type === "image_to_video" ||
      input.task.generation_type === "reference_to_video") &&
    inputImageUrls.length === 0
  ) {
    throw new Error("missing_retry_input_image");
  }
  const kieImageUrls = inputImageUrls.length
    ? await kieVideoService.uploadImagesToKieCdn(inputImageUrls)
    : undefined;

  let current = (await findVideoTaskById(input.task.id)) || input.task;
  let lastError: unknown = new Error("video_retry_attempts_exhausted");

  while (getVeoRetryAttemptCount(current) < KIE_VEO_RETRY_LIMIT) {
    const retryAttempt = getVeoRetryAttemptCount(current) + 1;
    const attemptNo = Math.max(current.active_attempt_no || 1, retryAttempt) + 1;
    const claimed = await claimVeoRetryAttempt({
      taskId: current.id,
      failedExternalTaskId,
      maxAttempts: KIE_VEO_RETRY_LIMIT,
      event: {
        attemptNo,
        role: "retry",
        provider: "kie",
        apiFamily,
        model:
          current.model_type ||
          (apiFamily === "kie_jobs_seedance"
            ? "bytedance/seedance-2-fast"
            : "veo3_fast"),
        event: "video_retry_submission_claimed",
        status: "starting",
        trigger: "provider_transient_failure",
        errorCode: failureCode == null ? undefined : String(failureCode),
        errorMessage: sanitizeProviderText(failureMessage),
        occurredAt: new Date().toISOString(),
      },
    });

    if (!claimed) {
      const refreshed = await findVideoTaskById(current.id);
      const activeExternalTaskId =
        refreshed?.active_external_task_id || refreshed?.kie_task_id || "";
      if (refreshed && activeExternalTaskId && activeExternalTaskId !== failedExternalTaskId) {
        console.info(LOG_PREFIX, {
          event: "stale_failure_ignored_for_active_retry",
          source,
          localTaskId: current.id,
          failedExternalTaskId,
          activeExternalTaskId,
          activeAttemptNo: refreshed.active_attempt_no,
          retryAttemptCount: refreshed.veo_retry_attempt_count,
        });
        return {
          externalTaskId: activeExternalTaskId,
          task: refreshed,
          retryAttempt: refreshed.veo_retry_attempt_count || retryAttempt,
          outcome: "stale",
        };
      }
      if (refreshed?.veo_retry_claimed_at) {
        console.info(LOG_PREFIX, {
          event: "retry_submission_already_claimed",
          source,
          localTaskId: current.id,
          retryAttempt: refreshed.veo_retry_attempt_count,
          failedExternalTaskId,
        });
        return {
          externalTaskId:
            refreshed.active_external_task_id || refreshed.kie_task_id || failedExternalTaskId,
          task: refreshed,
          retryAttempt: refreshed.veo_retry_attempt_count || retryAttempt,
          outcome: "already_active",
        };
      }
      current = refreshed || current;
      break;
    }

    console.info(LOG_PREFIX, {
      event: "retry_submission_claimed",
      source,
      localTaskId: claimed.id,
      retryAttempt,
      failedExternalTaskId,
    });

    let acceptedExternalTaskId: string | undefined;
    try {
      const requestParams =
        claimed.request_params && typeof claimed.request_params === "object"
          ? claimed.request_params
          : {};
      const audioUrls = Array.isArray(requestParams.audioUrls)
        ? requestParams.audioUrls.filter(
            (value): value is string => typeof value === "string" && value.length > 0
          )
        : [];
      const retryResponse = await kieVideoService.startVideoGeneration({
        prompt: claimed.prompt || "",
        model:
          claimed.model_type ||
          (apiFamily === "kie_jobs_seedance"
            ? "bytedance/seedance-2-fast"
            : "veo3_fast"),
        imageUrls: kieImageUrls,
        audioUrls,
        aspectRatio: claimed.aspect_ratio,
        duration: apiFamily === "kie_jobs_seedance"
          ? resolveKieSeedanceRetryDuration(
              claimed.model_type,
              mapSecondsToSeedanceDuration(claimed.duration),
            )
          : claimed.generation_type === "reference_to_video" ||
              (claimed.generation_type === "image_to_video" && inputImageUrls.length === 1)
            ? 8
            : parseDuration(claimed.duration) || 8,
        resolution: claimed.resolution || "720p",
        generationType:
          apiFamily === "kie_veo31"
            ? generationType(claimed, inputImageUrls)
            : undefined,
        webhook,
        generateAudio: requestParams.generateAudio !== false,
        fixedLens: requestParams.fixedLens === true,
        webSearch: requestParams.webSearch === true,
      });
      acceptedExternalTaskId = retryResponse.taskId;

      const finished = await finishVeoRetryAttempt({
        taskId: claimed.id,
        retryAttempt,
        externalTaskId: retryResponse.taskId,
        attemptNo,
        updates: {
          status: VideoTaskStatus.Processing,
          actual_provider: "kie",
          actual_model_type: claimed.model_type,
          actual_api_family: apiFamily,
          error_message: `${RETRY_MARKER_PREFIX}${retryAttempt}]`,
          provider_error_code: failureCode == null ? undefined : String(failureCode),
          provider_error_message: sanitizeProviderText(failureMessage),
          provider_error_stage: `${apiFamily}_retry_submitted`,
          provider_error_at: new Date().toISOString(),
          provider_error_details: {
            source,
            previousExternalTaskId: failedExternalTaskId,
            retryExternalTaskId: retryResponse.taskId,
            retryAttempt,
          },
        },
      });
      if (!finished) {
        const refreshed = await findVideoTaskById(claimed.id);
        console.warn(LOG_PREFIX, {
          event: "retry_submission_activation_conflict",
          source,
          localTaskId: claimed.id,
          retryAttempt,
          externalTaskId: retryResponse.taskId,
        });
        return {
          externalTaskId: retryResponse.taskId,
          task: refreshed || claimed,
          retryAttempt,
          outcome: "submitted",
        };
      }

      await appendVideoProviderAttemptEvent(claimed.id, {
        attemptNo,
        role: "retry",
        provider: "kie",
        apiFamily,
        model:
          claimed.model_type ||
          (apiFamily === "kie_jobs_seedance"
            ? "bytedance/seedance-2-fast"
            : "veo3_fast"),
          externalTaskId: retryResponse.taskId,
        event: "video_attempt_created",
        status: "processing",
        trigger: "provider_transient_failure",
        occurredAt: new Date().toISOString(),
      });
      console.info(LOG_PREFIX, {
        event: "retry_submission_accepted",
        source,
        localTaskId: claimed.id,
        retryAttempt,
        previousExternalTaskId: failedExternalTaskId,
        externalTaskId: retryResponse.taskId,
      });
      return {
        externalTaskId: retryResponse.taskId,
        task: finished,
        retryAttempt,
        outcome: "submitted",
      };
    } catch (error) {
      // Once KIE accepted a task, never submit another generation merely because
      // persisting its id failed. Retry the local write once and leave a critical
      // log for reconciliation if the database is still unavailable.
      if (acceptedExternalTaskId) {
        let recovered: VideoTask | null | undefined;
        try {
          recovered = await finishVeoRetryAttempt({
            taskId: claimed.id,
            retryAttempt,
            externalTaskId: acceptedExternalTaskId,
            attemptNo,
            updates: {
              status: VideoTaskStatus.Processing,
              actual_provider: "kie",
              actual_model_type: claimed.model_type,
              actual_api_family: apiFamily,
              error_message: `${RETRY_MARKER_PREFIX}${retryAttempt}]`,
              provider_error_stage: `${apiFamily}_retry_submitted_recovered`,
              provider_error_at: new Date().toISOString(),
            },
          });
        } catch (recoveryError) {
          console.error(LOG_PREFIX, {
            event: "retry_task_id_persistence_failed",
            source,
            localTaskId: claimed.id,
            retryAttempt,
            externalTaskId: acceptedExternalTaskId,
            error: sanitizeProviderText(recoveryError),
          });
        }
        return {
          externalTaskId: acceptedExternalTaskId,
          task: recovered || (await findVideoTaskById(claimed.id)) || claimed,
          retryAttempt,
          outcome: "submitted",
        };
      }

      const latestFailure = providerFailure(error);
      lastError = new KieVeoRetrySubmissionFailure(
        latestFailure.code,
        latestFailure.message
      );
      try {
        await releaseVeoRetryAttempt({
          taskId: claimed.id,
          retryAttempt,
          updates: {
            active_attempt_no: attemptNo,
            provider_error_code: latestFailure.code || undefined,
            provider_error_message: sanitizeProviderText(latestFailure.message),
            provider_error_stage: `${apiFamily}_retry_submission_failed`,
            provider_error_at: new Date().toISOString(),
          },
        });
        await appendVideoProviderAttemptEvent(claimed.id, {
          attemptNo,
          role: "retry",
          provider: "kie",
          apiFamily,
          model:
            claimed.model_type ||
            (apiFamily === "kie_jobs_seedance"
              ? "bytedance/seedance-2-fast"
              : "veo3_fast"),
          event: "video_retry_submission_failed",
          status: "failed",
          trigger: "provider_retry_submission_failure",
          errorCode: latestFailure.code || undefined,
          errorMessage: sanitizeProviderText(latestFailure.message),
          occurredAt: new Date().toISOString(),
        });
      } catch (persistenceError) {
        console.error(LOG_PREFIX, {
          event: "retry_failure_persistence_failed",
          source,
          localTaskId: claimed.id,
          retryAttempt,
          failedExternalTaskId,
          failureClass: latestFailure.failureClass,
          error: sanitizeProviderText(persistenceError),
        });
      }
      console.error(LOG_PREFIX, {
        event: "retry_submission_failed",
        source,
        localTaskId: claimed.id,
        retryAttempt,
        failedExternalTaskId,
        failureClass: latestFailure.failureClass,
        error: sanitizeProviderText(latestFailure.message),
      });
      if (!isTransientKieVeoFailure(latestFailure.code, latestFailure.message)) {
        throw lastError;
      }
      current = (await findVideoTaskById(claimed.id)) || {
        ...claimed,
        veo_retry_attempt_count: retryAttempt,
        veo_retry_claimed_at: null,
      };
    }
  }

  throw lastError;
}

// Backward-compatible export for existing Veo callers. The implementation is
// now shared with Seedance so callback and polling retries use one atomic claim.
export const submitKieVeoRetryUntilAccepted =
  submitKieVideoRetryUntilAccepted;
