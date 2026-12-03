import {
  claimVideoProviderPoll,
  findVideoTaskById,
  recordVideoProviderPollResult,
} from "@/models/video-task";
import {
  KIE_GROK_IMAGINE_15_API_FAMILY,
  KIE_GROK_IMAGINE_15_MODEL,
  kieGrokImagineVideoService,
} from "@/services/kie-grok-imagine-video";
import {
  hasGrokFallbackProcessingExpired,
  hasGrokFallbackStartExpired,
  isKieGrokFallbackTask,
  isKieGrokTask,
  retryKieGrokFallback,
} from "@/services/video-provider-fallback";
import {
  completeVideoTaskFromProvider,
  failVideoTaskAndRefundOnce,
} from "@/services/video-task-finalizer";
import { VideoProviderAttemptRole, VideoTask, VideoTaskStatus } from "@/types/video-task";
import { sanitizeProviderText } from "@/services/video-fallback-observability";

const LOG_PREFIX = "[VideoFallbackPoller]";
const NORMAL_POLL_INTERVAL_MS = 10_000;
// The lease covers provider query plus possible R2 transfer/finalization.
// A short lease can let concurrent frontend requests upload the same video twice.
const POLL_LEASE_MS = 120_000;
const MAX_POLL_BACKOFF_MS = 60_000;

export type VideoFallbackPollSource = "frontend";

function nextPollAt(delayMs: number) {
  return new Date(Date.now() + delayMs).toISOString();
}

function failedTaskView(
  task: VideoTask,
  errorMessage: string,
  attemptRole: VideoProviderAttemptRole
): VideoTask {
  return {
    ...task,
    status: VideoTaskStatus.Failed,
    ...(attemptRole === "fallback" ? { fallback_status: "exhausted" as const } : {}),
    error_message: errorMessage,
  };
}

async function failExpiredGrokTask(
  task: VideoTask,
  kind: "create" | "processing",
  attemptRole: VideoProviderAttemptRole
): Promise<VideoTask> {
  const isCreateTimeout = kind === "create";
  const errorCode = isCreateTimeout
    ? attemptRole === "fallback"
      ? "fallback_create_timeout"
      : "grok_primary_create_timeout"
    : attemptRole === "fallback"
      ? "grok_processing_timeout"
      : "grok_primary_processing_timeout";
  const errorMessage = "generation_provider_temporarily_failed_refunded";
  const finalization = await failVideoTaskAndRefundOnce({
    task,
    errorMessage,
    updates: {
      ...(attemptRole === "fallback" ? { fallback_status: "exhausted" as const } : {}),
      provider_error_code: errorCode,
      provider_error_message: isCreateTimeout
        ? `Grok ${attemptRole} create outcome remained unknown`
        : `Grok ${attemptRole} task exceeded the processing deadline`,
      provider_error_stage: isCreateTimeout
        ? `kie_grok_${attemptRole}_create_timeout`
        : `kie_grok_${attemptRole}_polling_timeout`,
      provider_error_at: new Date().toISOString(),
    },
    attemptEvent: {
      attemptNo: task.active_attempt_no || 4,
      role: attemptRole,
      provider: "kie",
      apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
      model: KIE_GROK_IMAGINE_15_MODEL,
      externalTaskId: task.active_external_task_id || undefined,
      event: "video_attempt_failed",
      status: "failed",
      errorCode,
      errorMessage: isCreateTimeout
        ? "No task id or callback received before the create deadline"
        : "Grok task exceeded the processing deadline",
      occurredAt: new Date().toISOString(),
    },
  });

  console.warn(LOG_PREFIX, {
    event: "grok_timeout_finalized",
    localTaskId: task.id,
    attemptNo: task.active_attempt_no,
    externalTaskId: task.active_external_task_id,
    timeoutKind: kind,
    claimed: finalization.claimed,
    refunded: finalization.refunded,
  });

  return finalization.claimed
    ? failedTaskView(task, errorMessage, attemptRole)
    : (await findVideoTaskById(task.id)) || task;
}

export async function pollKieGrokFallbackTask(
  task: VideoTask,
  source: VideoFallbackPollSource
): Promise<VideoTask> {
  if (task.status !== VideoTaskStatus.Processing || !isKieGrokTask(task)) {
    return task;
  }

  const attemptRole: VideoProviderAttemptRole = isKieGrokFallbackTask(task)
    ? "fallback"
    : "primary";

  if (hasGrokFallbackStartExpired(task)) {
    return failExpiredGrokTask(task, "create", attemptRole);
  }
  const primaryCreateExpired =
    attemptRole === "primary" &&
    !task.active_external_task_id &&
    Date.now() - new Date(task.created_at).getTime() > 15 * 60 * 1000;
  if (primaryCreateExpired) {
    return failExpiredGrokTask(task, "create", attemptRole);
  }
  const primaryProcessingExpired =
    attemptRole === "primary" &&
    Date.now() - new Date(task.created_at).getTime() > 25 * 60 * 1000;
  if (hasGrokFallbackProcessingExpired(task) || primaryProcessingExpired) {
    return failExpiredGrokTask(task, "processing", attemptRole);
  }

  const externalTaskId = task.active_external_task_id;
  const attemptNo = task.active_attempt_no || 4;
  if (
    !externalTaskId ||
    (attemptRole === "fallback" && task.fallback_status !== "processing")
  ) return task;

  const claimed = await claimVideoProviderPoll({
    taskId: task.id,
    attemptNo,
    nextPollAt: nextPollAt(POLL_LEASE_MS),
  });
  if (!claimed) return task;

  try {
    const providerStatus = await kieGrokImagineVideoService.getTaskStatus(externalTaskId);
    const stateChanged = providerStatus.rawState !== task.provider_last_state;
    if (stateChanged || providerStatus.status === "succeeded" || providerStatus.status === "failed") {
      console.info(LOG_PREFIX, {
        event: "grok_poll_state",
        source,
        localTaskId: task.id,
        attemptNo,
        externalTaskId,
        previousState: task.provider_last_state,
        providerState: providerStatus.rawState,
        normalizedStatus: providerStatus.status,
      });
    }

    if (providerStatus.status === "succeeded") {
      const originalUrl = providerStatus.videoUrls[0];
      if (!originalUrl) {
        const retried = await retryKieGrokFallback({
          task: claimed,
          failureCode: "missing_result_url",
          failureMessage: "Grok succeeded without a video URL",
        });
        if (retried) return retried;
        const finalization = await failVideoTaskAndRefundOnce({
          task: claimed,
          errorMessage: "generation_processing_failed_refunded",
          updates: {
            ...(attemptRole === "fallback" ? { fallback_status: "exhausted" as const } : {}),
            provider_error_code: "missing_result_url",
            provider_error_message: "Grok polling succeeded without a video URL",
            provider_error_stage: "kie_grok_polling_invalid_success",
            provider_error_at: new Date().toISOString(),
          },
        });
        return finalization.claimed
          ? failedTaskView(claimed, "generation_processing_failed_refunded", attemptRole)
          : (await findVideoTaskById(task.id)) || task;
      }

      const completed = await completeVideoTaskFromProvider({
        task: claimed,
        originalUrl,
        provider: "kie",
        apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
        model: KIE_GROK_IMAGINE_15_MODEL,
        externalTaskId,
        attemptNo,
        attemptRole,
        costTime: providerStatus.costTime,
      });
      return completed.completed
        ? {
            ...claimed,
            status: VideoTaskStatus.Completed,
            generated_video_url: completed.generatedVideoUrl,
            output_video_url: originalUrl,
            ...(attemptRole === "fallback" ? { fallback_status: "succeeded" as const } : {}),
            error_message: null,
          }
        : (await findVideoTaskById(task.id)) || task;
    }

    if (providerStatus.status === "failed") {
      const failureMessage = providerStatus.errorMessage || "Grok Imagine fallback failed";
      const retried = await retryKieGrokFallback({
        task: claimed,
        failureCode: providerStatus.errorCode,
        failureMessage,
      });
      if (retried) return retried;
      const finalization = await failVideoTaskAndRefundOnce({
        task: claimed,
        errorMessage: "generation_provider_failed_refunded",
        updates: {
          ...(attemptRole === "fallback" ? { fallback_status: "exhausted" as const } : {}),
          provider_error_code: providerStatus.errorCode || "grok_failed",
          provider_error_message: sanitizeProviderText(failureMessage),
          provider_error_stage: "kie_grok_polling_failed",
          provider_error_at: new Date().toISOString(),
          provider_error_details: {
            provider: "kie",
            apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
            externalTaskId,
            attemptNo,
            rawState: providerStatus.rawState,
            source,
          },
        },
        attemptEvent: {
          attemptNo,
          role: attemptRole,
          provider: "kie",
          apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
          model: KIE_GROK_IMAGINE_15_MODEL,
          externalTaskId,
          event: "video_attempt_failed",
          status: "failed",
          errorCode: providerStatus.errorCode,
          errorMessage: sanitizeProviderText(failureMessage),
          occurredAt: new Date().toISOString(),
        },
      });
      return finalization.claimed
        ? failedTaskView(claimed, "generation_provider_failed_refunded", attemptRole)
        : (await findVideoTaskById(task.id)) || task;
    }

    await recordVideoProviderPollResult({
      taskId: task.id,
      attemptNo,
      externalTaskId,
      providerState: providerStatus.rawState,
      nextPollAt: nextPollAt(NORMAL_POLL_INTERVAL_MS),
      failed: false,
    });
    return {
      ...claimed,
      provider_last_state: providerStatus.rawState || claimed.provider_last_state,
      provider_poll_failures: 0,
      provider_next_poll_at: nextPollAt(NORMAL_POLL_INTERVAL_MS),
    };
  } catch (error) {
    const failures = (claimed.provider_poll_failures || 0) + 1;
    const backoffMs = Math.min(
      MAX_POLL_BACKOFF_MS,
      NORMAL_POLL_INTERVAL_MS * Math.max(2, 2 ** Math.min(failures, 3))
    );
    await recordVideoProviderPollResult({
      taskId: task.id,
      attemptNo,
      externalTaskId,
      nextPollAt: nextPollAt(backoffMs),
      failed: true,
    });
    console.warn(LOG_PREFIX, {
      event: "grok_poll_query_failed",
      source,
      localTaskId: task.id,
      attemptNo,
      externalTaskId,
      consecutiveFailures: failures,
      backoffMs,
      error: sanitizeProviderText(error),
    });
    return task;
  }
}
