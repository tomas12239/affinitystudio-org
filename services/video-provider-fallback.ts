import { createHmac, timingSafeEqual } from "node:crypto";
import {
  activateVideoFallback,
  appendVideoProviderAttemptEvent,
  claimVideoStageRetry,
  finishVideoStageRetry,
  claimVideoFallback,
  findVideoTaskById,
  releaseVideoStageRetry,
  updateVideoTask,
} from "@/models/video-task";
import {
  kieVideoService,
  KIE_SEEDANCE_1_5_PRO_MODEL,
  resolveKieVideoApiFamily,
} from "@/services/kie-video";
import {
  KIE_GROK_IMAGINE_15_API_FAMILY,
  KIE_GROK_IMAGINE_15_MODEL,
  KieGrokRequestError,
  kieGrokImagineVideoService,
} from "@/services/kie-grok-imagine-video";
import { VideoProviderAttemptEvent, VideoTask } from "@/types/video-task";
import {
  classifyKieVeoFailure,
  isNewerActiveKieVeoRetry,
  isTransientKieVeoFailureClass,
  shouldFallbackKieVeoFailure,
} from "@/services/kie-veo-failure-classifier";
import { sanitizeProviderText } from "@/services/video-fallback-observability";
import { SEED_FAST_FALLBACK_DURATION_SECONDS } from "@/services/seed-fast-video-fallback-policy";

export type FallbackStartResult =
  | { outcome: "started"; attemptNo: number; externalTaskId?: string; waitingForCallback?: boolean }
  | { outcome: "already_started"; attemptNo?: number; externalTaskId?: string }
  | { outcome: "veo_retry_active"; attemptNo?: number; externalTaskId?: string }
  | { outcome: "ineligible"; reason: string }
  | { outcome: "start_failed"; reason: string };

const FALLBACK_LOG_PREFIX = "[VideoFallback]";
const FALLBACK_CLAIM_MAX_ATTEMPTS = 3;
const FALLBACK_CLAIM_RETRY_DELAYS_MS = [75, 200];
export const KIE_GROK_FALLBACK_DURATION_SECONDS =
  SEED_FAST_FALLBACK_DURATION_SECONDS;

type GrokFallbackResolutionStrategy = "preserve" | "downscale_1080p_to_720p";

interface GrokFallbackResolution {
  requestedResolution: string;
  fallbackResolution: "480p" | "720p";
  resolutionStrategy: GrokFallbackResolutionStrategy;
}

function truncate(value: unknown, maxLength = 500) {
  return sanitizeProviderText(value, maxLength);
}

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

function getStoredRetryCount(task: VideoTask) {
  const match = task.error_message?.match(/\[kie-video-auto-retry:(\d+)\]/);
  const markerCount = match ? Number(match[1]) || 0 : 0;
  return Math.max(0, task.veo_retry_attempt_count || 0, markerCount);
}

function parseDurationSeconds(task: VideoTask) {
  const requestDuration = task.request_params?.durationSeconds;
  const parsed = Number(requestDuration || String(task.duration || "8").replace(/s$/i, ""));
  return Number.isInteger(parsed) ? parsed : 8;
}

export function resolveGrokFallbackResolution(task: VideoTask): GrokFallbackResolution | undefined {
  const requestedResolution = (task.resolution || "720p").toLowerCase();
  if (requestedResolution === "480p" || requestedResolution === "720p") {
    return {
      requestedResolution,
      fallbackResolution: requestedResolution,
      resolutionStrategy: "preserve",
    };
  }
  if (requestedResolution === "1080p") {
    return {
      requestedResolution,
      fallbackResolution: "720p",
      resolutionStrategy: "downscale_1080p_to_720p",
    };
  }
  return undefined;
}

function getSigningSecret() {
  return process.env.VIDEO_WEBHOOK_SIGNING_SECRET || process.env.KIE_API_KEY || "";
}

function signaturePayload(taskId: string, attemptNo: number) {
  return `${taskId}:${attemptNo}:kie:${KIE_GROK_IMAGINE_15_API_FAMILY}`;
}

export function signGrokFallbackCallback(taskId: string, attemptNo: number) {
  const secret = getSigningSecret();
  if (!secret) throw new Error("missing_video_webhook_signing_secret");
  return createHmac("sha256", secret).update(signaturePayload(taskId, attemptNo)).digest("hex");
}

export function verifyGrokFallbackCallback(taskId: string, attemptNo: number, token: string) {
  if (!token) return false;
  const expected = signGrokFallbackCallback(taskId, attemptNo);
  const actualBuffer = Buffer.from(token);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}

export function buildGrokWebhookUrl(taskId: string, attemptNo: number) {
  const configured = process.env.KIE_GROK_IMAGINE15_WEBHOOK_URL;
  const baseUrl = process.env.NGROK_URL || process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL;
  const raw = configured || (baseUrl ? `${baseUrl}/api/webhooks/kie/grok-imagine-15` : "");
  if (!raw) throw new Error("missing_kie_grok_imagine15_webhook_url");

  const webhook = new URL(raw);
  webhook.search = "";
  webhook.pathname = `${webhook.pathname.replace(/\/$/, "")}/${encodeURIComponent(taskId)}/${attemptNo}/${signGrokFallbackCallback(taskId, attemptNo)}`;
  return webhook.toString();
}

function checkGrokEligibility(task: VideoTask, code: unknown, message: string) {
  const primaryFamily = resolveKieVideoApiFamily(task.model_type);
  const seedance15Primary = task.model_type === KIE_SEEDANCE_1_5_PRO_MODEL;
  if (
    task.provider !== "kie" ||
    (primaryFamily !== "kie_veo31" && !seedance15Primary)
  ) {
    return "not_kie_veo31";
  }
  const failureClass = classifyKieVeoFailure(code, message);
  const seedFastShouldFallback =
    seedance15Primary &&
    failureClass !== "safety_blocked" &&
    failureClass !== "validation_failed";
  if (!seedFastShouldFallback && !shouldFallbackKieVeoFailure(failureClass)) {
    return failureClass;
  }
  if (
    isTransientKieVeoFailureClass(failureClass) &&
    getStoredRetryCount(task) < 2
  ) {
    return "primary_retries_not_exhausted";
  }

  const images = parseInputImageUrls(task);
  if ((task.generation_type === "image_to_video" || task.generation_type === "reference_to_video") && images.length < 1) {
    return "single_image_required";
  }

  if (!resolveGrokFallbackResolution(task)) return "resolution_not_supported";
  return undefined;
}

function resolveGrokFallbackAspectRatio(value?: string) {
  if (["1:1", "16:9", "9:16", "3:2", "2:3", "auto"].includes(value || "")) {
    return value || "16:9";
  }
  if (value === "4:3") return "3:2";
  if (value === "3:4") return "2:3";
  if (value === "21:9") return "16:9";
  return "16:9";
}

export function isKieGrokFallbackTask(task: VideoTask) {
  return (
    task.actual_provider === "kie" &&
    task.actual_api_family === KIE_GROK_IMAGINE_15_API_FAMILY &&
    (task.fallback_status === "starting" || task.fallback_status === "processing")
  );
}

export function isKieGrokTask(task: VideoTask) {
  return (
    task.actual_provider === "kie" &&
    task.actual_api_family === KIE_GROK_IMAGINE_15_API_FAMILY &&
    task.status === "processing"
  );
}

export function hasGrokFallbackStartExpired(task: VideoTask, maxAgeMs = 15 * 60 * 1000) {
  if (task.fallback_status !== "starting" || task.active_external_task_id || !task.fallback_started_at) return false;
  return Date.now() - new Date(task.fallback_started_at).getTime() > maxAgeMs;
}

export function hasGrokFallbackProcessingExpired(task: VideoTask, maxAgeMs = 25 * 60 * 1000) {
  if (task.fallback_status !== "processing" || !task.fallback_started_at) return false;
  return Date.now() - new Date(task.fallback_started_at).getTime() > maxAgeMs;
}

function waitForFallbackClaimRetry(delayMs: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, delayMs));
}

async function claimVideoFallbackWithRetry(
  input: Parameters<typeof claimVideoFallback>[0],
  source: "webhook" | "polling" | "submission"
): Promise<{
  claimed?: VideoTask;
  alreadyStarted?: VideoTask;
  veoRetryActive?: VideoTask;
  claimAttempts: number;
}> {
  for (let claimAttempt = 1; claimAttempt <= FALLBACK_CLAIM_MAX_ATTEMPTS; claimAttempt += 1) {
    const claimed = await claimVideoFallback(input);
    if (claimed) return { claimed, claimAttempts: claimAttempt };

    let refreshed: VideoTask | null | undefined;
    try {
      refreshed = await findVideoTaskById(input.taskId);
    } catch (error) {
      console.warn(FALLBACK_LOG_PREFIX, {
        event: "fallback_claim_refresh_failed",
        localTaskId: input.taskId,
        attemptNo: input.attemptNo,
        claimAttempt,
        maxClaimAttempts: FALLBACK_CLAIM_MAX_ATTEMPTS,
        source,
        error: truncate(error),
      });
    }

    if (refreshed?.fallback_status === "starting" || refreshed?.fallback_status === "processing") {
      return { alreadyStarted: refreshed, claimAttempts: claimAttempt };
    }

    const newerActiveVeoAttempt = refreshed
      ? isNewerActiveKieVeoRetry(
          {
            status: refreshed.status,
            apiFamily:
              refreshed.actual_api_family || resolveKieVideoApiFamily(refreshed.model_type),
            fallbackStatus: refreshed.fallback_status,
            activeExternalTaskId: refreshed.active_external_task_id,
            activeAttemptNo: refreshed.active_attempt_no,
            veoRetryClaimedAt: refreshed.veo_retry_claimed_at,
          },
          input.failedExternalTaskId,
          input.attemptNo
        )
      : false;
    if (newerActiveVeoAttempt && refreshed) {
      console.info(FALLBACK_LOG_PREFIX, {
        event: "fallback_claim_superseded_by_veo_retry",
        localTaskId: input.taskId,
        failedExternalTaskId: input.failedExternalTaskId,
        activeExternalTaskId: refreshed.active_external_task_id,
        activeAttemptNo: refreshed.active_attempt_no,
        fallbackAttemptNo: input.attemptNo,
        claimAttempt,
        source,
      });
      return { veoRetryActive: refreshed, claimAttempts: claimAttempt };
    }

    if (claimAttempt < FALLBACK_CLAIM_MAX_ATTEMPTS) {
      const delayMs = FALLBACK_CLAIM_RETRY_DELAYS_MS[claimAttempt - 1] || 200;
      console.warn(FALLBACK_LOG_PREFIX, {
        event: "fallback_claim_retry_scheduled",
        localTaskId: input.taskId,
        attemptNo: input.attemptNo,
        claimAttempt,
        nextClaimAttempt: claimAttempt + 1,
        maxClaimAttempts: FALLBACK_CLAIM_MAX_ATTEMPTS,
        delayMs,
        source,
      });
      await waitForFallbackClaimRetry(delayMs);
    }
  }

  console.error(FALLBACK_LOG_PREFIX, {
    event: "fallback_claim_retries_exhausted",
    localTaskId: input.taskId,
    attemptNo: input.attemptNo,
    maxClaimAttempts: FALLBACK_CLAIM_MAX_ATTEMPTS,
    source,
  });
  return { claimAttempts: FALLBACK_CLAIM_MAX_ATTEMPTS };
}

export async function tryStartKieGrokFallback(input: {
  task: VideoTask;
  failedExternalTaskId: string;
  failureCode: unknown;
  failureMessage: string;
  source: "webhook" | "polling" | "submission";
}): Promise<FallbackStartResult> {
  const { task, failedExternalTaskId, failureCode, failureMessage, source } = input;

  if (task.fallback_status === "starting" || task.fallback_status === "processing") {
    return {
      outcome: "already_started",
      attemptNo: task.active_attempt_no,
      externalTaskId: task.active_external_task_id || undefined,
    };
  }

  const ineligibleReason = checkGrokEligibility(task, failureCode, failureMessage);
  if (ineligibleReason) {
    console.info(FALLBACK_LOG_PREFIX, {
      event: "fallback_ineligible",
      localTaskId: task.id,
      failedExternalTaskId,
      reason: ineligibleReason,
      source,
      retryCount: getStoredRetryCount(task),
    });
    return { outcome: "ineligible", reason: ineligibleReason };
  }

  const retryCount = getStoredRetryCount(task);
  const failureClass = classifyKieVeoFailure(failureCode, failureMessage);
  const fallbackImageUrls = parseInputImageUrls(task);
  const resolutionMapping = resolveGrokFallbackResolution(task)!;
  const inputImageStrategy =
    fallbackImageUrls.length > 1
      ? "first_image_only"
      : fallbackImageUrls.length === 1
        ? "single_image"
        : "none";
  const fallbackAspectRatio = resolveGrokFallbackAspectRatio(task.aspect_ratio);
  const requestedDuration = parseDurationSeconds(task);
  const attemptNo = Math.max(task.active_attempt_no || 1, retryCount + 1) + 1;
  const now = new Date().toISOString();
  const fallbackReason = `${source}:${failureClass}:${String(failureCode || "unknown")}:${truncate(failureMessage, 200)}`;
  const startingEvent: VideoProviderAttemptEvent = {
    attemptNo,
    role: "fallback",
    provider: "kie",
    apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
    model: KIE_GROK_IMAGINE_15_MODEL,
    event: "video_fallback_claimed",
    status: "starting",
    trigger:
      failureClass === "audio_generation_failed"
        ? "provider_capability_failure"
        : "primary_retries_exhausted",
    errorCode: failureCode == null ? undefined : String(failureCode),
    errorMessage: truncate(failureMessage),
    occurredAt: now,
  };

  const claimResult = await claimVideoFallbackWithRetry(
    {
      taskId: task.id,
      failedExternalTaskId,
      attemptNo,
      actualProvider: "kie",
      actualModelType: KIE_GROK_IMAGINE_15_MODEL,
      actualApiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
      fallbackReason,
      event: startingEvent,
    },
    source
  );
  const claimed = claimResult.claimed;

  if (!claimed) {
    const refreshed = claimResult.alreadyStarted;
    if (refreshed?.fallback_status === "starting" || refreshed?.fallback_status === "processing") {
      console.info(FALLBACK_LOG_PREFIX, {
        event: "fallback_skipped_duplicate",
        localTaskId: task.id,
        attemptNo: refreshed.active_attempt_no,
        externalTaskId: refreshed.active_external_task_id,
        claimAttempts: claimResult.claimAttempts,
        source,
      });
      return {
        outcome: "already_started",
        attemptNo: refreshed.active_attempt_no,
        externalTaskId: refreshed.active_external_task_id || undefined,
      };
    }
    const activeVeoRetry = claimResult.veoRetryActive;
    if (activeVeoRetry) {
      return {
        outcome: "veo_retry_active",
        attemptNo: activeVeoRetry.active_attempt_no,
        externalTaskId: activeVeoRetry.active_external_task_id || undefined,
      };
    }
    return { outcome: "start_failed", reason: "fallback_claim_failed" };
  }

  console.info(FALLBACK_LOG_PREFIX, {
    event: "fallback_claimed",
    localTaskId: task.id,
    attemptNo,
    failedExternalTaskId,
    source,
    provider: "kie",
    apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
    model: KIE_GROK_IMAGINE_15_MODEL,
    failureClass,
    inputImageCount: fallbackImageUrls.length,
    inputImageStrategy,
    droppedInputImageCount: Math.max(0, fallbackImageUrls.length - 1),
    requestedResolution: resolutionMapping.requestedResolution,
    fallbackResolution: resolutionMapping.fallbackResolution,
    resolutionStrategy: resolutionMapping.resolutionStrategy,
    requestedAspectRatio: task.aspect_ratio || "16:9",
    fallbackAspectRatio,
    requestedDuration,
    fallbackDuration: KIE_GROK_FALLBACK_DURATION_SECONDS,
    claimAttempts: claimResult.claimAttempts,
  });

  try {
    // Grok accepts one reference image. Preserve upload order and degrade
    // multi-image Veo requests to the first image only.
    const uploadedFallbackImages = fallbackImageUrls[0]
      ? await kieVideoService.uploadImagesToKieCdn([fallbackImageUrls[0]])
      : [];
    const imageUrl = uploadedFallbackImages[0];
    const externalTaskId = await kieGrokImagineVideoService.createTask({
      localTaskId: task.id,
      attemptNo,
      prompt: task.prompt || "",
      imageUrl,
      aspectRatio: fallbackAspectRatio,
      resolution: resolutionMapping.fallbackResolution,
      duration: KIE_GROK_FALLBACK_DURATION_SECONDS,
      callbackUrl: buildGrokWebhookUrl(task.id, attemptNo),
    });

    const activated = await activateVideoFallback({
      taskId: task.id,
      attemptNo,
      externalTaskId,
      diagnostics: {
        veo_retry_attempt_count: 0,
        veo_retry_claimed_at: null,
        error_message: null,
        provider_error_code: failureCode == null ? undefined : String(failureCode),
        provider_error_message: truncate(failureMessage),
        provider_error_stage: "kie_grok_fallback_submitted",
        provider_error_at: now,
        provider_error_details: {
          source,
          failedExternalTaskId,
          fallbackExternalTaskId: externalTaskId,
          attemptNo,
          inputImageCount: fallbackImageUrls.length,
          inputImageStrategy,
          droppedInputImageCount: Math.max(0, fallbackImageUrls.length - 1),
          requestedResolution: resolutionMapping.requestedResolution,
          fallbackResolution: resolutionMapping.fallbackResolution,
          resolutionStrategy: resolutionMapping.resolutionStrategy,
          requestedAspectRatio: task.aspect_ratio || "16:9",
          fallbackAspectRatio,
          requestedDuration,
          fallbackDuration: KIE_GROK_FALLBACK_DURATION_SECONDS,
          failureClass,
          claimAttempts: claimResult.claimAttempts,
        },
      },
    });

    if (!activated) {
      console.warn(FALLBACK_LOG_PREFIX, {
        event: "fallback_activation_ignored",
        localTaskId: task.id,
        attemptNo,
        externalTaskId,
      });
      return { outcome: "already_started", attemptNo, externalTaskId };
    }

    await appendVideoProviderAttemptEvent(task.id, {
      attemptNo,
      role: "fallback",
      provider: "kie",
      apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
      model: KIE_GROK_IMAGINE_15_MODEL,
      externalTaskId,
      event: "video_attempt_created",
      status: "processing",
      trigger: "primary_retries_exhausted",
      occurredAt: new Date().toISOString(),
    });

    console.info(FALLBACK_LOG_PREFIX, {
      event: "fallback_submitted",
      localTaskId: task.id,
      attemptNo,
      externalTaskId,
      provider: "kie",
      apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
      model: KIE_GROK_IMAGINE_15_MODEL,
      inputImageCount: fallbackImageUrls.length,
      inputImageStrategy,
      droppedInputImageCount: Math.max(0, fallbackImageUrls.length - 1),
      requestedResolution: resolutionMapping.requestedResolution,
      fallbackResolution: resolutionMapping.fallbackResolution,
      resolutionStrategy: resolutionMapping.resolutionStrategy,
    });
    return { outcome: "started", attemptNo, externalTaskId };
  } catch (error) {
    const message = truncate(error);
    const outcomeUnknown = error instanceof KieGrokRequestError && error.outcomeUnknown;
    await appendVideoProviderAttemptEvent(task.id, {
      attemptNo,
      role: "fallback",
      provider: "kie",
      apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
      model: KIE_GROK_IMAGINE_15_MODEL,
      event: outcomeUnknown ? "video_attempt_create_unknown" : "video_attempt_create_failed",
      status: outcomeUnknown ? "starting" : "failed",
      trigger: "primary_retries_exhausted",
      errorCode: error instanceof KieGrokRequestError && error.statusCode ? String(error.statusCode) : undefined,
      errorMessage: message,
      occurredAt: new Date().toISOString(),
    });

    console.error(FALLBACK_LOG_PREFIX, {
      event: outcomeUnknown ? "fallback_create_unknown" : "fallback_create_failed",
      localTaskId: task.id,
      attemptNo,
      provider: "kie",
      apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
      inputImageCount: fallbackImageUrls.length,
      inputImageStrategy,
      requestedResolution: resolutionMapping.requestedResolution,
      fallbackResolution: resolutionMapping.fallbackResolution,
      resolutionStrategy: resolutionMapping.resolutionStrategy,
      error: message,
    });

    if (outcomeUnknown) {
      return { outcome: "started", attemptNo, waitingForCallback: true };
    }

    const retryBase = await updateVideoTask(task.id, {
      fallback_status: "processing",
      veo_retry_attempt_count: 0,
      veo_retry_claimed_at: null,
      active_external_task_id: null,
      error_message: null,
    });
    const retried = await retryKieGrokFallback({
      task: retryBase,
      failureCode:
        error instanceof KieGrokRequestError && error.statusCode
          ? String(error.statusCode)
          : undefined,
      failureMessage: message,
    });
    if (retried) {
      return {
        outcome: "started",
        attemptNo: retried.active_attempt_no || attemptNo + 1,
        externalTaskId: retried.active_external_task_id || undefined,
        waitingForCallback: !retried.active_external_task_id,
      };
    }

    await updateVideoTask(task.id, {
      fallback_status: "exhausted",
      provider_error_stage: "kie_grok_fallback_create_failed",
      provider_error_message: message,
      provider_error_at: new Date().toISOString(),
    });
    return { outcome: "start_failed", reason: message };
  }
}

export async function retryKieGrokFallback(input: {
  task: VideoTask;
  failureCode?: string;
  failureMessage: string;
}) {
  let task = (await findVideoTaskById(input.task.id)) || input.task;
  while (getStoredRetryCount(task) < 2) {
    const retryCount = getStoredRetryCount(task) + 1;
    const attemptNo = (task.active_attempt_no || 1) + 1;
    const failedExternalTaskId = task.active_external_task_id || "";
    const claimed = await claimVideoStageRetry({
      task,
      provider: "kie",
      apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
      failedExternalTaskId,
      maxRetries: 2,
      event: {
        attemptNo,
        role: "retry",
        provider: "kie",
        apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
        model: KIE_GROK_IMAGINE_15_MODEL,
        event: "video_retry_submission_claimed",
        status: "starting",
        trigger: "provider_failure",
        errorCode: input.failureCode,
        errorMessage: truncate(input.failureMessage),
        occurredAt: new Date().toISOString(),
      },
    });
    if (!claimed) return (await findVideoTaskById(task.id)) || task;

    const fallbackImages = parseInputImageUrls(claimed);
    const resolutionMapping = resolveGrokFallbackResolution(claimed);
    if (!resolutionMapping) return null;
    try {
      const uploadedImages = fallbackImages[0]
        ? await kieVideoService.uploadImagesToKieCdn([fallbackImages[0]])
        : [];
      const externalTaskId = await kieGrokImagineVideoService.createTask({
        localTaskId: claimed.id,
        attemptNo,
        prompt: claimed.prompt || "",
        imageUrl: uploadedImages[0],
        aspectRatio: resolveGrokFallbackAspectRatio(claimed.aspect_ratio),
        resolution: resolutionMapping.fallbackResolution,
        duration: KIE_GROK_FALLBACK_DURATION_SECONDS,
        callbackUrl: buildGrokWebhookUrl(claimed.id, attemptNo),
      });
      const activated = await finishVideoStageRetry({
        taskId: claimed.id,
        provider: "kie",
        apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
        retryCount,
        externalTaskId,
        updates: {
          fallback_status: "processing",
          provider_last_state: "processing",
          provider_next_poll_at: new Date().toISOString(),
          error_message: null,
        },
      });
      if (!activated) return (await findVideoTaskById(claimed.id)) || claimed;
      await appendVideoProviderAttemptEvent(claimed.id, {
        attemptNo,
        role: "retry",
        provider: "kie",
        apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
        model: KIE_GROK_IMAGINE_15_MODEL,
        externalTaskId,
        event: "video_attempt_created",
        status: "processing",
        trigger: "provider_failure",
        occurredAt: new Date().toISOString(),
      });
      return activated;
    } catch (error) {
      const outcomeUnknown =
        error instanceof KieGrokRequestError && error.outcomeUnknown;
      await releaseVideoStageRetry({
        taskId: claimed.id,
        provider: "kie",
        apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
        retryCount,
        updates: {
          ...(outcomeUnknown
            ? {
                fallback_status: "starting" as const,
                active_external_task_id: null,
              }
            : {}),
          provider_error_code:
            error instanceof KieGrokRequestError && error.statusCode
              ? String(error.statusCode)
              : null,
          provider_error_message: truncate(error),
          provider_error_stage: "kie_grok_retry_create_failed",
          provider_error_at: new Date().toISOString(),
        },
      });
      if (outcomeUnknown) return (await findVideoTaskById(claimed.id)) || claimed;
      task = (await findVideoTaskById(claimed.id)) || claimed;
    }
  }
  return null;
}
