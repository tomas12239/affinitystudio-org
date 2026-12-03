import {
  claimVideoProviderPoll,
  findVideoTaskById,
  updateVideoTask,
} from "@/models/video-task";
import {
  AGNES_VIDEO_API_FAMILY,
  AGNES_VIDEO_PROVIDER,
  AgnesVideoRequestError,
  getAgnesVideoStatus,
} from "@/services/agnes-video";
import { applyAgnesVideoStatus } from "@/services/agnes-video-task";
import {
  ensureSeedFastTaskExecutionPath,
  handleAgnesStageFailure,
  VIDEO_UNTRACKED_START_GRACE_MS,
} from "@/services/agnes-seed-fast-chain";
import { resolveAgnesRetryDelayMs } from "@/services/agnes-video-retry-policy";
import { sanitizeProviderText } from "@/services/video-fallback-observability";
import { VideoTask, VideoTaskStatus } from "@/types/video-task";
import {
  AGNES_REQUEST_MIN_INTERVAL_MS,
  tryClaimAgnesRequestSlot,
} from "@/services/agnes-video-request-scheduler";

function nextPollAt(delayMs = AGNES_REQUEST_MIN_INTERVAL_MS) {
  return new Date(Date.now() + Math.max(AGNES_REQUEST_MIN_INTERVAL_MS, delayMs)).toISOString();
}

function storedAgnesTaskId(task: VideoTask) {
  const value = task.request_params?.agnesTaskId;
  return typeof value === "string" ? value : undefined;
}

export function isAgnesStatusPollCandidate(task: VideoTask) {
  return (
    task.status === VideoTaskStatus.Processing &&
    task.actual_provider === AGNES_VIDEO_PROVIDER &&
    task.actual_api_family === AGNES_VIDEO_API_FAMILY &&
    Boolean(task.active_external_task_id)
  );
}

export function selectVisibleAgnesTask(tasks: VideoTask[]) {
  return tasks
    .filter(
      (candidate) =>
        candidate.status === VideoTaskStatus.Processing &&
        candidate.actual_provider === AGNES_VIDEO_PROVIDER &&
        candidate.actual_api_family === AGNES_VIDEO_API_FAMILY,
    )
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))[0];
}

export async function pollAgnesVideoTask(
  inputTask: VideoTask,
  source: "frontend" | "page",
) {
  if (!isAgnesStatusPollCandidate(inputTask)) return inputTask;

  const attemptNo = inputTask.active_attempt_no || 1;
  const claimed = await claimVideoProviderPoll({
    taskId: inputTask.id,
    attemptNo,
    nextPollAt: nextPollAt(),
  });
  if (!claimed) return (await findVideoTaskById(inputTask.id)) || inputTask;

  const hasSharedSlot = await tryClaimAgnesRequestSlot(claimed.request_params?.agnesAccountId === "secondary" ? "secondary" : "primary");
  if (!hasSharedSlot) {
    console.info("[AgnesVideoReconciler]", {
      event: "status_query_deferred_shared_rate_limit",
      localTaskId: claimed.id,
      source,
    });
    return claimed;
  }

  const videoId = claimed.active_external_task_id!;
  try {
    const providerStatus = await getAgnesVideoStatus(
      videoId,
      storedAgnesTaskId(claimed),
      claimed.actual_model_type || claimed.model_type,
      claimed.request_params?.agnesAccountId === "secondary" ? "secondary" : "primary",
    );
    if (
      providerStatus.state === "failed" ||
      (providerStatus.state === "completed" && !providerStatus.url)
    ) {
      return handleAgnesStageFailure({
        task: claimed,
        failedExternalTaskId: videoId,
        failureCode:
          providerStatus.state === "failed" ? "agnes_failed" : "missing_result_url",
        failureMessage: providerStatus.error || "Agnes generation failed",
      });
    }
    return applyAgnesVideoStatus(claimed, providerStatus);
  } catch (error) {
    const status = error instanceof AgnesVideoRequestError ? error.status : undefined;
    const retryAfterMs =
      error instanceof AgnesVideoRequestError ? error.retryAfterMs : undefined;
    const taskAgeMs = Date.now() - new Date(claimed.created_at).getTime();
    const terminalQueryFailure =
      status === 400 || status === 401 || (status === 404 && taskAgeMs >= 120_000);
    const safeError = sanitizeProviderText(error);
    console.warn("[AgnesVideoReconciler]", {
      event: "status_query_failed",
      localTaskId: claimed.id,
      source,
      status,
      terminalQueryFailure,
      error: safeError,
    });
    if (terminalQueryFailure) {
      return handleAgnesStageFailure({
        task: claimed,
        failedExternalTaskId: videoId,
        failureCode: status ? String(status) : undefined,
        failureMessage: safeError,
        retryable: false,
      });
    }

    const retryDelayMs = resolveAgnesRetryDelayMs({
      status,
      retryAfterMs,
    });
    await updateVideoTask(claimed.id, {
      provider_last_polled_at: new Date().toISOString(),
      provider_next_poll_at: nextPollAt(retryDelayMs),
      provider_poll_failures: (claimed.provider_poll_failures || 0) + 1,
      provider_error_code: status ? String(status) : null,
      provider_error_message: safeError,
      provider_error_stage: "agnes_video_query_transient_failure",
      provider_error_at: new Date().toISOString(),
    });
    return (await findVideoTaskById(claimed.id)) || claimed;
  }
}

export async function reconcileVisibleAgnesTask(tasks: VideoTask[]) {
  try {
    const task = selectVisibleAgnesTask(tasks);
    if (!task) return;

    if (!task.active_external_task_id) {
      await ensureSeedFastTaskExecutionPath({
        task,
        reason: "agnes_page_reconcile_missing_external_task_id",
        graceMs: VIDEO_UNTRACKED_START_GRACE_MS,
      });
      return;
    }
    await pollAgnesVideoTask(task, "page");
  } catch (error) {
    console.warn("[AgnesVideoReconciler]", {
      event: "page_reconcile_failed",
      error: sanitizeProviderText(error),
    });
  }
}
