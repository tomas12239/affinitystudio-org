import { isAgnesQueueState } from "@/services/agnes-backpressure";
import { canQueueAgnesError, enqueueAgnesTask } from "@/services/agnes-video-queue";
import {
  appendVideoProviderAttemptEvent,
  claimVideoStageRetry,
  findVideoTaskById,
  failUnchargedVideoTrial,
  finishVideoStageRetry,
  releaseVideoStageRetry,
  transitionVideoProvider,
  updateVideoTask,
} from "@/models/video-task";
import {
  AGNES_VIDEO_API_FAMILY,
  AGNES_VIDEO_MODEL,
  AGNES_VIDEO_PROVIDER,
  AgnesVideoRequestError,
  createAgnesVideo,
  hasAgnesVideoApiKey,
} from "@/services/agnes-video";
import { applyAgnesVideoStatus } from "@/services/agnes-video-task";
import {
  AGNES_VIDEO_RETRY_LIMIT,
  getAgnesRetryJitterMs,
  resolveAgnesRetryDelayMs,
} from "@/services/agnes-video-retry-policy";
import {
  KIE_SEEDANCE_1_5_PRO_MODEL,
  kieVideoService,
} from "@/services/kie-video";
import { buildSignedKieVeoWebhookUrl } from "@/services/kie-veo-webhook-signing";
import {
  getKieVideoRetryAttemptCount,
  getKieVeoRetryFailure,
  submitKieVideoRetryUntilAccepted,
} from "@/services/kie-veo-retry-coordinator";
import {
  classifyKieVeoFailure,
  isTransientKieVeoFailureClass,
} from "@/services/kie-veo-failure-classifier";
import { tryStartKieGrokFallback } from "@/services/video-provider-fallback";
import { sanitizeProviderText } from "@/services/video-fallback-observability";
import { failVideoTaskAndRefundOnce } from "@/services/video-task-finalizer";
import {
  resolveAgnesDurationSeconds,
  SEED_FAST_FALLBACK_DURATION_SECONDS,
} from "@/services/seed-fast-video-fallback-policy";
import { VideoTask, VideoTaskStatus } from "@/types/video-task";

export const VIDEO_MODEL_RETRY_LIMIT = 2;
export const VIDEO_STAGE_RETRY_LEASE_MS = 120_000;
export const VIDEO_UNTRACKED_START_GRACE_MS = 15_000;

export type SeedFastExecutionRecoveryAction =
  | "none"
  | "retry_agnes"
  | "fail_without_charge"
  | "fail_and_refund";

function hasFreshRetryLease(task: VideoTask, nowMs: number) {
  if (!task.veo_retry_claimed_at) return false;
  const claimedAt = new Date(task.veo_retry_claimed_at).getTime();
  return Number.isFinite(claimedAt) && nowMs - claimedAt < VIDEO_STAGE_RETRY_LEASE_MS;
}

export function resolveSeedFastExecutionRecoveryAction(
  task: VideoTask,
  options: { nowMs?: number; graceMs?: number } = {},
): SeedFastExecutionRecoveryAction {
  if (task.status !== VideoTaskStatus.Processing) return "none";
  if (task.active_external_task_id) return "none";

  const nowMs = options.nowMs ?? Date.now();
  if (hasFreshRetryLease(task, nowMs)) return "none";

  const lastActivityAt = new Date(task.updated_at || task.created_at).getTime();
  const graceMs = options.graceMs ?? 0;
  if (
    graceMs > 0 &&
    Number.isFinite(lastActivityAt) &&
    nowMs - lastActivityAt < graceMs
  ) {
    return "none";
  }

  if (isAgnesQueueState(task.provider_last_state)) return "none";

  if (task.request_params?.trial === true && task.credits_used === 0) {
    return "fail_without_charge";
  }
  if (
    task.actual_provider === AGNES_VIDEO_PROVIDER &&
    task.actual_api_family === AGNES_VIDEO_API_FAMILY
  ) {
    return "retry_agnes";
  }
  return "fail_and_refund";
}

function requestParams(task: VideoTask) {
  return task.request_params && typeof task.request_params === "object"
    ? task.request_params
    : {};
}

function inputImages(task: VideoTask) {
  const values = requestParams(task).imageUrls;
  return Array.isArray(values)
    ? values.filter((value): value is string => typeof value === "string")
    : [];
}

function inputAudio(task: VideoTask) {
  const values = requestParams(task).audioUrls;
  return Array.isArray(values)
    ? values.filter((value): value is string => typeof value === "string")
    : [];
}

function durationSeconds(task: VideoTask) {
  return resolveAgnesDurationSeconds(
    requestParams(task).durationSeconds || task.duration,
  );
}

function isUnsafePublicWebhookBase(url: string): boolean {
  return /(?:localhost|127\.0\.0\.1|0\.0\.0\.0|ngrok)/i.test(url);
}

function kieWebhookUrl() {
  const configured = process.env.KIE_VIDEO_WEBHOOK_URL?.trim();
  if (configured && !isUnsafePublicWebhookBase(configured)) {
    return buildSignedKieVeoWebhookUrl(configured);
  }
  const baseCandidates = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_WEB_URL,
    process.env.NEXT_PUBLIC_BASE_URL,
    "https://www.affinitystudio.org",
  ];
  const base =
    baseCandidates
      .map((item) => item?.trim().replace(/\/$/, ""))
      .find((item) => item && /^https:\/\//i.test(item) && !isUnsafePublicWebhookBase(item)) ||
    "https://www.affinitystudio.org";
  return buildSignedKieVeoWebhookUrl(`${base}/api/kie-video-webhook`);
}

function providerFailure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  const code =
    message.match(/KIE_VIDEO_(?:START|STATUS)_(\d+)/i)?.[1] ||
    message.match(/\b([45]\d{2})\b/)?.[1] ||
    "";
  return { code, message };
}

export async function startKieSeedanceStage(input: {
  task: VideoTask;
  failedExternalTaskId: string;
  reason: string;
}) {
  const attemptNo = (input.task.active_attempt_no || 1) + 1;
  const claimed = await transitionVideoProvider({
    task: input.task,
    expectedProvider: AGNES_VIDEO_PROVIDER,
    expectedApiFamily: AGNES_VIDEO_API_FAMILY,
    failedExternalTaskId: input.failedExternalTaskId,
    provider: "kie",
    model: KIE_SEEDANCE_1_5_PRO_MODEL,
    apiFamily: "kie_jobs_seedance",
    event: {
      attemptNo,
      role: "fallback",
      provider: "kie",
      apiFamily: "kie_jobs_seedance",
      model: KIE_SEEDANCE_1_5_PRO_MODEL,
      event: "video_provider_stage_claimed",
      status: "starting",
      trigger: input.reason,
      occurredAt: new Date().toISOString(),
    },
  });
  if (!claimed) return (await findVideoTaskById(input.task.id)) || input.task;

  try {
    const images = inputImages(claimed);
    const kieImages = images.length
      ? await kieVideoService.uploadImagesToKieCdn(images)
      : undefined;
    const started = await kieVideoService.startVideoGeneration({
      model: KIE_SEEDANCE_1_5_PRO_MODEL,
      prompt: claimed.prompt,
      imageUrls: kieImages,
      audioUrls: inputAudio(claimed),
      aspectRatio: claimed.aspect_ratio || "16:9",
      duration: SEED_FAST_FALLBACK_DURATION_SECONDS,
      resolution: claimed.resolution,
      webhook: kieWebhookUrl(),
      generateAudio: requestParams(claimed).generateAudio === true,
      fixedLens: requestParams(claimed).fixedLens === true,
      webSearch: requestParams(claimed).webSearch === true,
    });
    const activated = await updateVideoTask(claimed.id, {
      kie_task_id: started.taskId,
      active_external_task_id: started.taskId,
      active_attempt_no: attemptNo,
      provider_last_state: "processing",
      provider_next_poll_at: new Date().toISOString(),
      error_message: null,
    });
    await appendVideoProviderAttemptEvent(claimed.id, {
      attemptNo,
      role: "fallback",
      provider: "kie",
      apiFamily: "kie_jobs_seedance",
      model: KIE_SEEDANCE_1_5_PRO_MODEL,
      externalTaskId: started.taskId,
      event: "video_attempt_created",
      status: "processing",
      trigger: input.reason,
      occurredAt: new Date().toISOString(),
    });
    return activated;
  } catch (error) {
    const failure = providerFailure(error);
    return handleKieSeedanceStageFailure({
      task: claimed,
      failedExternalTaskId: "",
      failureCode: failure.code,
      failureMessage: failure.message,
      source: "submission",
    });
  }
}

export async function handleAgnesStageFailure(input: {
  task: VideoTask;
  failedExternalTaskId: string;
  failureCode?: string;
  failureMessage: string;
  retryable?: boolean;
  retryAfterMs?: number;
}) {
  let task = (await findVideoTaskById(input.task.id)) || input.task;
  const canRetry = input.retryable !== false && hasAgnesVideoApiKey();
  while (
    canRetry &&
    task.actual_provider === AGNES_VIDEO_PROVIDER &&
    (task.veo_retry_attempt_count || 0) < AGNES_VIDEO_RETRY_LIMIT
  ) {
    const retryCount = (task.veo_retry_attempt_count || 0) + 1;
    const attemptNo = (task.active_attempt_no || 1) + 1;
    const claimed = await claimVideoStageRetry({
      task,
      provider: AGNES_VIDEO_PROVIDER,
      apiFamily: AGNES_VIDEO_API_FAMILY,
      failedExternalTaskId: input.failedExternalTaskId,
      maxRetries: AGNES_VIDEO_RETRY_LIMIT,
      event: {
        attemptNo,
        role: "retry",
        provider: AGNES_VIDEO_PROVIDER,
        apiFamily: AGNES_VIDEO_API_FAMILY,
        model: AGNES_VIDEO_MODEL,
        event: "video_retry_submission_claimed",
        status: "starting",
        trigger: "provider_failure",
        errorCode: input.failureCode,
        errorMessage: sanitizeProviderText(input.failureMessage),
        occurredAt: new Date().toISOString(),
      },
    });
    if (!claimed) {
      const refreshed = (await findVideoTaskById(task.id)) || task;
      if (
        refreshed.status !== VideoTaskStatus.Processing ||
        refreshed.active_external_task_id ||
        refreshed.actual_provider !== AGNES_VIDEO_PROVIDER ||
        refreshed.actual_api_family !== AGNES_VIDEO_API_FAMILY ||
        hasFreshRetryLease(refreshed, Date.now())
      ) {
        return refreshed;
      }
      console.warn("[SeedFastChain]", {
        event: "agnes_retry_claim_unavailable_fallback",
        localTaskId: refreshed.id,
        failureCode: input.failureCode,
      });
      return startKieSeedanceStage({
        task: refreshed,
        failedExternalTaskId: refreshed.active_external_task_id || "",
        reason: "agnes_retry_claim_unavailable",
      });
    }

    try {
      const failureStatus = Number(input.failureCode) || undefined;
      const retryDelayMs = resolveAgnesRetryDelayMs({
        status: failureStatus,
        retryAfterMs: input.retryAfterMs,
        jitterMs: getAgnesRetryJitterMs(failureStatus),
      });
      if (retryDelayMs > 0) {
        await updateVideoTask(claimed.id, {
          provider_last_state: "retry_waiting",
          provider_next_poll_at: new Date(Date.now() + retryDelayMs).toISOString(),
        });
        console.info("[SeedFastChain]", {
          event: "agnes_retry_backoff",
          localTaskId: claimed.id,
          providerStatus: failureStatus,
          retryDelayMs,
          retryCount,
        });
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
      const created = await createAgnesVideo({
        beforeSubmit: async (agnesAccountId) => {
          await updateVideoTask(claimed.id, { request_params: { ...requestParams(claimed), agnesAccountId } });
        },
        prompt: claimed.prompt,
        imageUrls: inputImages(claimed),
        resolution: claimed.resolution,
        aspectRatio: claimed.aspect_ratio || "16:9",
        durationSeconds: durationSeconds(claimed),
      });
      const updatedParams = {
        ...requestParams(claimed),
        agnesAccountId: created.accountId,
        agnesTaskId: created.taskId,
        agnesVideoId: created.videoId,
        agnesRequest: created.request,
      };
      const activated = await finishVideoStageRetry({
        taskId: claimed.id,
        provider: AGNES_VIDEO_PROVIDER,
        apiFamily: AGNES_VIDEO_API_FAMILY,
        retryCount,
        externalTaskId: created.videoId,
        updates: {
          request_params: updatedParams,
          actual_model_type: AGNES_VIDEO_MODEL,
          model_type: AGNES_VIDEO_MODEL,
          provider_last_state: created.state,
          provider_next_poll_at: new Date().toISOString(),
          retry_count: retryCount,
          error_message: null,
        },
      });
      if (!activated) return (await findVideoTaskById(task.id)) || task;
      await appendVideoProviderAttemptEvent(claimed.id, {
        attemptNo,
        role: "retry",
        provider: AGNES_VIDEO_PROVIDER,
        apiFamily: AGNES_VIDEO_API_FAMILY,
        model: AGNES_VIDEO_MODEL,
        externalTaskId: created.videoId,
        event: "video_attempt_created",
        status: created.state,
        trigger: "provider_failure",
        occurredAt: new Date().toISOString(),
      });
      if (created.state === "completed") {
        return applyAgnesVideoStatus(activated, created);
      }
      if (created.state === "failed") {
        task = activated;
        input.failedExternalTaskId = created.videoId;
        input.failureMessage = created.error || "Agnes retry failed";
        continue;
      }
      return activated;
    } catch (error) {
      await releaseVideoStageRetry({
        taskId: claimed.id,
        provider: AGNES_VIDEO_PROVIDER,
        apiFamily: AGNES_VIDEO_API_FAMILY,
        retryCount,
        updates: {
          provider_error_code:
            error instanceof AgnesVideoRequestError && error.status
              ? String(error.status)
              : null,
          provider_error_message: sanitizeProviderText(error),
          provider_error_stage: "agnes_video_retry_create_failed",
          provider_error_at: new Date().toISOString(),
          provider_last_state: "retry_failed",
          provider_next_poll_at: null,
        },
      });
      task = (await findVideoTaskById(claimed.id)) || claimed;
      if (canQueueAgnesError(error)) return enqueueAgnesTask(task, error);
      if (error instanceof AgnesVideoRequestError && (error.outcomeUnknown || error.status === 429)) {
        await failVideoTaskAndRefundOnce({ task, errorMessage: "generation_provider_failed_refunded", updates: {
          provider_error_code: error.outcomeUnknown ? "submission_outcome_unknown" : "agnes_accounts_rate_limited",
          provider_error_stage: "agnes_retry_stopped",
        } });
        return (await findVideoTaskById(task.id)) || task;
      }
    }
  }

  task = (await findVideoTaskById(task.id)) || task;
  return startKieSeedanceStage({
    task,
    failedExternalTaskId:
      task.active_external_task_id || input.failedExternalTaskId || "",
    reason: "agnes_retries_exhausted",
  });
}

export async function ensureSeedFastTaskExecutionPath(input: {
  task: VideoTask;
  reason: string;
  graceMs?: number;
}) {
  let task = (await findVideoTaskById(input.task.id)) || input.task;
  let action = resolveSeedFastExecutionRecoveryAction(task, {
    graceMs: input.graceMs,
  });
  if (action === "none") return task;

  if (action === "fail_without_charge") {
    // If reservation won the race, leave the charged task to its submitter.
    // If cleanup won, the reservation RPC rejects the now-terminal task.
    return (await failUnchargedVideoTrial(task.id)) || (await findVideoTaskById(task.id)) || task;
  }

  if (action === "retry_agnes") {
    task = await handleAgnesStageFailure({
      task,
      failedExternalTaskId: "",
      failureCode: "missing_external_task_id",
      failureMessage: input.reason,
      retryable: true,
    });
    task = (await findVideoTaskById(task.id)) || task;
    action = resolveSeedFastExecutionRecoveryAction(task);
  }

  if (action === "retry_agnes") {
    task = await startKieSeedanceStage({
      task,
      failedExternalTaskId: "",
      reason: `${input.reason}_fallback`,
    });
    task = (await findVideoTaskById(task.id)) || task;
    action = resolveSeedFastExecutionRecoveryAction(task);
  }

  if (action === "fail_and_refund" || action === "retry_agnes") {
    await failVideoTaskAndRefundOnce({
      task,
      errorMessage: "generation_provider_failed_refunded",
      updates: {
        provider_error_code: "missing_external_task_id",
        provider_error_message: input.reason,
        provider_error_stage: "seed_fast_untracked_processing_recovered",
        provider_error_at: new Date().toISOString(),
      },
    });
    task = (await findVideoTaskById(task.id)) || task;
  }

  return task;
}

export async function handleKieSeedanceStageFailure(input: {
  task: VideoTask;
  failedExternalTaskId: string;
  failureCode: unknown;
  failureMessage: string;
  source: "polling" | "submission" | "webhook";
}) {
  let task = (await findVideoTaskById(input.task.id)) || input.task;
  let failureCode = input.failureCode;
  let failureMessage = input.failureMessage;
  let failureClass = classifyKieVeoFailure(failureCode, failureMessage);

  if (
    isTransientKieVeoFailureClass(failureClass) &&
    getKieVideoRetryAttemptCount(task) < VIDEO_MODEL_RETRY_LIMIT
  ) {
    try {
      const retried = await submitKieVideoRetryUntilAccepted({
        task,
        failedExternalTaskId: input.failedExternalTaskId,
        failureCode,
        failureMessage,
        source: input.source,
      });
      return retried.task;
    } catch (error) {
      const retryFailure = getKieVeoRetryFailure(error);
      if (retryFailure) {
        failureCode = retryFailure.code;
        failureMessage = retryFailure.message;
        failureClass = retryFailure.failureClass;
      }
      task = (await findVideoTaskById(task.id)) || task;
    }
  }

  const fallback = await tryStartKieGrokFallback({
    task,
    failedExternalTaskId: input.failedExternalTaskId,
    failureCode,
    failureMessage,
    source: input.source,
  });
  if (
    fallback.outcome === "started" ||
    fallback.outcome === "already_started" ||
    fallback.outcome === "veo_retry_active"
  ) {
    return (await findVideoTaskById(task.id)) || task;
  }

  const errorMessage = "generation_provider_failed_refunded";
  await failVideoTaskAndRefundOnce({
    task,
    errorMessage,
    updates: {
      provider_error_code: String(failureCode || "") || null,
      provider_error_message: sanitizeProviderText(failureMessage),
      provider_error_stage: "seed_fast_chain_exhausted_before_grok",
      provider_error_at: new Date().toISOString(),
    },
  });
  return (
    (await findVideoTaskById(task.id)) || {
      ...task,
      status: VideoTaskStatus.Failed,
      error_message: errorMessage,
    }
  );
}
