import {
  appendVideoProviderAttemptEvent,
  findVideoTaskById,
  updateVideoTask,
} from "@/models/video-task";
import {
  AGNES_VIDEO_API_FAMILY,
  AGNES_VIDEO_MODEL,
  AGNES_VIDEO_PROVIDER,
  AgnesVideoStatus,
} from "@/services/agnes-video";
import {
  completeVideoTaskFromProvider,
  failVideoTaskAndRefundOnce,
} from "@/services/video-task-finalizer";
import { sanitizeProviderText } from "@/services/video-fallback-observability";
import { VideoTask } from "@/types/video-task";

const AGNES_STATUS_POLL_INTERVAL_MS = 13_000;

export async function applyAgnesVideoStatus(
  task: VideoTask,
  providerStatus: AgnesVideoStatus,
) {
  const externalTaskId =
    providerStatus.videoId ||
    task.active_external_task_id ||
    providerStatus.taskId ||
    "";
  const attemptNo = task.active_attempt_no || 1;

  if (providerStatus.state === "completed") {
    if (!providerStatus.url) {
      await failVideoTaskAndRefundOnce({
        task,
        errorMessage: "generation_provider_invalid_response_refunded",
        updates: {
          provider_last_state: "failed",
          provider_error_code: "missing_result_url",
          provider_error_message: "Agnes completed without metadata.url",
          provider_error_stage: "agnes_video_query_completed_without_url",
          provider_error_at: new Date().toISOString(),
          provider_error_details: {
            progress: providerStatus.progress,
            seconds: providerStatus.seconds,
            size: providerStatus.size,
          },
        },
      });
    } else {
      await completeVideoTaskFromProvider({
        task,
        originalUrl: providerStatus.url,
        provider: AGNES_VIDEO_PROVIDER,
        apiFamily: AGNES_VIDEO_API_FAMILY,
        model: task.actual_model_type || task.model_type,
        externalTaskId,
        attemptNo,
      });
    }
  } else if (providerStatus.state === "failed") {
    const providerMessage = sanitizeProviderText(
      providerStatus.error || "Agnes video generation failed",
    );
    await failVideoTaskAndRefundOnce({
      task,
      errorMessage: "generation_provider_failed_refunded",
      updates: {
        provider_last_state: "failed",
        provider_error_code: "agnes_failed",
        provider_error_message: providerMessage,
        provider_error_stage: "agnes_video_generation_failed",
        provider_error_at: new Date().toISOString(),
        provider_error_details: {
          progress: providerStatus.progress,
          seconds: providerStatus.seconds,
          size: providerStatus.size,
        },
      },
      attemptEvent: {
        attemptNo,
        role: attemptNo > 1 ? "retry" : "primary",
        provider: AGNES_VIDEO_PROVIDER,
        apiFamily: AGNES_VIDEO_API_FAMILY,
        model: task.actual_model_type || task.model_type,
        externalTaskId,
        event: "video_attempt_failed",
        status: "failed",
        errorCode: "agnes_failed",
        errorMessage: providerMessage,
        occurredAt: new Date().toISOString(),
      },
    });
  } else {
    await updateVideoTask(task.id, {
      provider_last_state: providerStatus.state,
      provider_last_polled_at: new Date().toISOString(),
      provider_next_poll_at: new Date(
        Date.now() + AGNES_STATUS_POLL_INTERVAL_MS,
      ).toISOString(),
      provider_poll_failures: 0,
      provider_error_details: {
        progress: providerStatus.progress,
        seconds: providerStatus.seconds,
        size: providerStatus.size,
      },
    });
  }

  return (await findVideoTaskById(task.id)) || task;
}

export async function recordAgnesTaskCreated(input: {
  task: VideoTask;
  taskId: string;
  videoId: string;
  submissionAttempt: number;
  request: Record<string, unknown>;
  state: string;
  seconds?: string;
  size?: string;
}) {
  const requestParams = {
    ...(input.task.request_params || {}),
    agnesTaskId: input.taskId,
    agnesVideoId: input.videoId,
    agnesRequest: input.request,
  };
  const updated = await updateVideoTask(input.task.id, {
    provider: AGNES_VIDEO_PROVIDER,
    api_family: AGNES_VIDEO_API_FAMILY,
    actual_provider: AGNES_VIDEO_PROVIDER,
    actual_model_type: AGNES_VIDEO_MODEL,
    actual_api_family: AGNES_VIDEO_API_FAMILY,
    active_external_task_id: input.videoId,
    active_attempt_no: input.submissionAttempt,
    retry_count: Math.max(0, input.submissionAttempt - 1),
    veo_retry_attempt_count: Math.max(0, input.submissionAttempt - 1),
    provider_last_state: input.state,
    provider_next_poll_at: new Date().toISOString(),
    request_params: requestParams,
    provider_error_details: {
      agnesTaskId: input.taskId,
      agnesVideoId: input.videoId,
      seconds: input.seconds,
      size: input.size,
    },
    error_message: null,
  });
  await appendVideoProviderAttemptEvent(input.task.id, {
    attemptNo: input.submissionAttempt,
    role: input.submissionAttempt > 1 ? "retry" : "primary",
    provider: AGNES_VIDEO_PROVIDER,
    apiFamily: AGNES_VIDEO_API_FAMILY,
    model: AGNES_VIDEO_MODEL,
    externalTaskId: input.videoId,
    event: "video_attempt_created",
    status: input.state,
    trigger: "user_request",
    occurredAt: new Date().toISOString(),
  });
  return updated;
}
