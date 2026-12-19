import { submittedTaskId } from '@/lib/generation-submission-context';
import { videoSubmissionIdentity } from "@/lib/video-submission-identity";
import { withContentModeration } from '@/lib/content-moderation';
import { moderatedTaskId } from '@/lib/moderation-context';
import { getVideoTrialPolicy } from "@/lib/trial-video-policy";
import { reserveVideoTrial } from "@/services/video-trial-reservation";
import { applyGenerationWait } from "@/lib/regional-delay";
import { NextRequest, NextResponse } from "next/server";
import { getUserUuid } from "@/services/user";
import { getUserCredits, reserveGenerationCredits } from "@/services/credit";
import { ensurePublicUrls } from "@/lib/image-generation-common";
import { getUuid } from "@/lib/hash";
import {
  appendVideoProviderAttemptEvent,
  getUserRecentProcessingVideoTasksCount,
  insertVideoTask,
  findVideoTaskById,
  updateVideoTaskIfStatus,
  updateVideoTaskStatus,
} from "@/models/video-task";
import { VideoTask, VideoTaskStatus } from "@/types/video-task";
import {
  kieVideoService,
  isKieSeedanceModel,
  KIE_SEEDANCE_1_5_PRO_MODEL,
  normalizeVeoDuration,
} from "@/services/kie-video";
import { validateKieVideoPrompt } from "@/lib/video-prompt-validation";
import { generationCountryFromHeaders, videoBrowserSignalsFromHeaders } from "@/lib/generation-content-safety";
import { CREDIT_BILLING_CONTEXT, normalizeBillingContext } from "@/lib/credit-billing-context";
import {
  findVideoModel,
  findVideoModelById,
  isSupportedSeedanceReferenceAudioUrl,
  SEED_FAST_VIDEO_MODEL_ID,
} from "@/lib/video-model-config";
import { buildSignedKieVeoWebhookUrl } from "@/services/kie-veo-webhook-signing";
import {
  classifyKieVeoFailure,
  isTransientKieVeoFailureClass,
} from "@/services/kie-veo-failure-classifier";
import {
  getKieVeoRetryFailure,
  getKieVideoRetryAttemptCount,
  getVeoRetryAttemptCount,
  submitKieVideoRetryUntilAccepted,
  submitKieVeoRetryUntilAccepted,
} from "@/services/kie-veo-retry-coordinator";
import {
  buildGrokWebhookUrl,
  isKieGrokTask,
  tryStartKieGrokFallback,
} from "@/services/video-provider-fallback";
import { pollKieGrokFallbackTask } from "@/services/video-fallback-poller";
import {
  completeVideoTaskFromProvider,
  failVideoTaskAndRefundOnce,
  reconcileVideoTaskRefund,
} from "@/services/video-task-finalizer";
import { sanitizeProviderText } from "@/services/video-fallback-observability";
import { buildInitialVideoTask } from "@/services/task-queue";
import { getVideoCreditRule } from "@/services/video-credit-rule";
import { findUserByUuid } from "@/models/user";

import {
  KIE_GROK_IMAGINE_15_API_FAMILY,
  KIE_GROK_IMAGINE_15_MODEL,
  KieGrokRequestError,
  kieGrokImagineVideoService,
} from "@/services/kie-grok-imagine-video";

export const runtime = "nodejs";

const VIDEO_CONCURRENCY_WINDOW_MINUTES = 15;
// Submission failures use the same persisted two-retry budget as webhook and
// polling failures. Keeping a second local retry loop here would multiply the
// provider requests before Grok fallback is allowed to start.
const INITIAL_SEEDANCE_RETRY_LIMIT = 0;
async function getRule(model: string, generationType: string, resolution: string, duration: string, billingContext: string) {
  return getVideoCreditRule({ model, generationType, resolution, duration, billingContext });
}
function videoWebhookUrl() {
  const configuredBase = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    "https://www.affinitystudio.org"
  )
    .trim()
    .replace(/\/$/, "");
  const safeBase = /(?:localhost|127\.0\.0\.1|0\.0\.0\.0|ngrok(?:-free)?\.(?:app|io))/i.test(
    configuredBase,
  )
    ? "https://www.affinitystudio.org"
    : configuredBase || "https://www.affinitystudio.org";
  const raw =
    process.env.KIE_VIDEO_WEBHOOK_URL &&
    !/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|ngrok)/i.test(process.env.KIE_VIDEO_WEBHOOK_URL)
      ? process.env.KIE_VIDEO_WEBHOOK_URL
      : `${safeBase}/api/kie-video-webhook`;
  return buildSignedKieVeoWebhookUrl(raw);
}

function isUsableVideoResultUrl(value?: string | null) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && !/\/api\/kie-video-webhook\/?$/i.test(url.pathname);
  } catch {
    return false;
  }
}

function providerFailure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  const code =
    message.match(/KIE_VIDEO_(?:START|STATUS)_(\d+)/i)?.[1] ||
    message.match(/\b([45]\d{2})\b/)?.[1] ||
    "";
  return { code, message };
}

function stableFailureCode(code: unknown, message: unknown) {
  const failureClass = classifyKieVeoFailure(code, String(message || ""));
  if (isTransientKieVeoFailureClass(failureClass)) {
    return "generation_provider_temporarily_failed_refunded";
  }
  if (/invalid response|missing result|no result|malformed/i.test(String(message || ""))) {
    return "generation_provider_invalid_response_refunded";
  }
  if (/processing|post-process|download|upload/i.test(String(message || ""))) {
    return "generation_processing_failed_refunded";
  }
  return "generation_provider_failed_refunded";
}

async function startKieVideoWithInitialRetry(input: {
  taskId: string;
  model: string;
  request: Parameters<typeof kieVideoService.startVideoGeneration>[0];
}) {
  const seedance = isKieSeedanceModel(input.model);
  let attemptNo = 1;

  while (true) {
    try {
      const started = await kieVideoService.startVideoGeneration(input.request);
      return { ...started, attemptNo };
    } catch (error) {
      const failure = providerFailure(error);
      const failureClass = classifyKieVeoFailure(
        failure.code,
        failure.message,
      );
      const retryableSeedanceSubmission =
        isTransientKieVeoFailureClass(failureClass) ||
        !/^(400|401|403|404|422)$/.test(String(failure.code));
      await appendVideoProviderAttemptEvent(input.taskId, {
        attemptNo,
        role: attemptNo > 1 ? "retry" : "primary",
        provider: "kie",
        apiFamily: seedance ? "kie_jobs_seedance" : "kie_veo31",
        model: input.model,
        event: "video_initial_submission_failed",
        status: "failed",
        trigger: attemptNo > 1 ? "provider_retry_submission_failure" : "user_request",
        errorCode: failure.code || undefined,
        errorMessage: sanitizeProviderText(failure.message),
        occurredAt: new Date().toISOString(),
      });

      const retriesUsed = attemptNo - 1;
      if (
        !seedance ||
        !retryableSeedanceSubmission ||
        retriesUsed >= INITIAL_SEEDANCE_RETRY_LIMIT
      ) {
        throw error;
      }

      const delayMs = Math.min(attemptNo * 500, 2_000);
      console.warn("[video:seedance] initial submission retry scheduled", {
        localTaskId: input.taskId,
        attemptNo,
        nextAttemptNo: attemptNo + 1,
        delayMs,
        failureClass,
      });
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attemptNo += 1;
    }
  }
}

async function handleVeoFailure(input: {
  task: VideoTask;
  failedExternalTaskId: string;
  failureCode: unknown;
  failureMessage: string;
  source: "submission" | "polling";
}) {
  let failureCode = input.failureCode;
  let failureMessage = input.failureMessage;
  let failureClass = classifyKieVeoFailure(failureCode, failureMessage);
  let task = (await findVideoTaskById(input.task.id)) || input.task;

  if (
    isTransientKieVeoFailureClass(failureClass) &&
    getVeoRetryAttemptCount(task) < 2
  ) {
    // video-fallback:submission-retry-budget-accounted
    // The atomic retry RPC persists submission, webhook, and polling retries
    // in the same two-retry budget.
    try {
      const retried = await submitKieVeoRetryUntilAccepted({
        task,
        failedExternalTaskId: input.failedExternalTaskId,
        failureCode,
        failureMessage,
        source: input.source,
      });
      return { outcome: "processing" as const, task: retried.task };
    } catch (error) {
      const retryFailure = getKieVeoRetryFailure(error);
      if (retryFailure) {
        failureCode = retryFailure.code;
        failureMessage = retryFailure.message;
        failureClass = retryFailure.failureClass;
      }
      console.warn("[video:veo] retry budget exhausted or submission failed", {
        event: "veo_retry_chain_exhausted",
        localTaskId: task.id,
        source: input.source,
        failureClass,
        error: sanitizeProviderText(error),
      });
      task = (await findVideoTaskById(task.id)) || task;
    }
  }

  if (
    failureClass === "audio_generation_failed" ||
    (isTransientKieVeoFailureClass(failureClass) &&
      getVeoRetryAttemptCount(task) >= 2)
  ) {
    const fallback = await tryStartKieGrokFallback({
      task,
      // Keep the identity captured by the failure handler immutable. A
      // concurrent webhook may already have activated a newer Veo retry; the
      // atomic fallback claim must compare against the task that actually
      // failed instead of that newer active task.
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
      return {
        outcome: "processing" as const,
        task: (await findVideoTaskById(task.id)) || task,
      };
    }
  }

  const errorMessage = stableFailureCode(
    failureCode,
    failureMessage
  );
  await failVideoTaskAndRefundOnce({
    task,
    errorMessage,
    updates: {
      provider_error_code: String(failureCode || "") || null,
      provider_error_message: sanitizeProviderText(failureMessage),
      provider_error_stage: `kie_veo_${input.source}_terminal_failure`,
      provider_error_at: new Date().toISOString(),
    },
  });
  return {
    outcome: "failed" as const,
    task: (await findVideoTaskById(task.id)) || {
      ...task,
      status: VideoTaskStatus.Failed,
      error_message: errorMessage,
    },
  };
}

async function handleSeedanceFailure(input: {
  task: VideoTask;
  failedExternalTaskId: string;
  failureCode: unknown;
  failureMessage: string;
  source: "polling" | "submission";
}) {
  let failureCode = input.failureCode;
  let failureMessage = input.failureMessage;
  let failureClass = classifyKieVeoFailure(failureCode, failureMessage);
  let task = (await findVideoTaskById(input.task.id)) || input.task;

  if (
    isTransientKieVeoFailureClass(failureClass) &&
    getKieVideoRetryAttemptCount(task) < 2
  ) {
    try {
      const retried = await submitKieVideoRetryUntilAccepted({
        task,
        failedExternalTaskId: input.failedExternalTaskId,
        failureCode,
        failureMessage,
        source: input.source,
      });
      return { outcome: "processing" as const, task: retried.task };
    } catch (error) {
      const retryFailure = getKieVeoRetryFailure(error);
      if (retryFailure) {
        failureCode = retryFailure.code;
        failureMessage = retryFailure.message;
        failureClass = retryFailure.failureClass;
      }
      console.warn("[video:seedance] retry budget exhausted or submission failed", {
        localTaskId: task.id,
        source: input.source,
        failureClass,
        error: sanitizeProviderText(error),
      });
      task = (await findVideoTaskById(task.id)) || task;
    }
  }

  if (
    input.task.model_type === KIE_SEEDANCE_1_5_PRO_MODEL &&
    (failureClass === "audio_generation_failed" ||
      isTransientKieVeoFailureClass(failureClass))
  ) {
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
      return {
        outcome: "processing" as const,
        task: (await findVideoTaskById(task.id)) || task,
      };
    }
  }

  const errorMessage = stableFailureCode(failureCode, failureMessage);
  await failVideoTaskAndRefundOnce({
    task,
    errorMessage,
    updates: {
      provider_error_code: String(failureCode || "") || null,
      provider_error_message: sanitizeProviderText(failureMessage),
      provider_error_stage: `kie_seedance_${input.source}_terminal_failure`,
      provider_error_at: new Date().toISOString(),
      provider_error_details: {
        provider: "kie",
        apiFamily: "kie_jobs_seedance",
        failedExternalTaskId: input.failedExternalTaskId,
        retryAttempts: getKieVideoRetryAttemptCount(task),
      },
    },
  });
  return {
    outcome: "failed" as const,
    task: (await findVideoTaskById(task.id)) || {
      ...task,
      status: VideoTaskStatus.Failed,
      error_message: errorMessage,
    },
  };
}

async function generateWithoutModeration(request: NextRequest) {
  let body: Record<string, any>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "invalid_request_body" }, { status: 400 });
  }
  const userUuid = await getUserUuid();
  if (!userUuid) return NextResponse.json({ success: false, error: "authentication_required" }, { status: 401 });
  let charged = 0; let taskId: string | undefined;
  try {
    const requestedModelId = String(body.modelId || "");
    const modelConfig =
      findVideoModelById(requestedModelId) ||
      (!requestedModelId ? findVideoModel(String(body.modelType || "")) : undefined);
    if (!modelConfig) return NextResponse.json({ success: false, error: "unsupported_video_model" }, { status: 422 });
    const validation = validateKieVideoPrompt(body.prompt, modelConfig.modelType,
      generationCountryFromHeaders(request.headers), videoBrowserSignalsFromHeaders(request.headers));
    if (!validation.valid) return NextResponse.json({ success: false, error: validation.error }, { status: 400 });
    const model = modelConfig.modelType;
    const seedance = isKieSeedanceModel(model);
    const veo = modelConfig.apiFamily === "kie_veo31";
    const grok = modelConfig.apiFamily === KIE_GROK_IMAGINE_15_API_FAMILY;
    console.info("[video:generate] request accepted for validation", { userUuid, model, apiFamily: modelConfig.apiFamily, mode: body.mode, promptLength: validation.valid ? validation.value.length : 0, requestedImageCount: Array.isArray(body.imageUrls) ? body.imageUrls.length : 0, resolution: body.resolution, duration: body.duration, aspectRatio: body.aspectRatio });
    const requestedImages = Array.isArray(body.imageUrls) ? body.imageUrls.filter((url: unknown) => typeof url === "string" && url.length > 0) : [];
    const audioUrls = Array.isArray(body.audioUrls) ? body.audioUrls.filter((url: unknown) => typeof url === "string" && url.length > 0) : [];
    const mode = body.mode === "reference_to_video" ? "reference_to_video" : body.mode === "image_to_video" ? "image_to_video" : "text_to_video";
    if (mode !== "text_to_video" && !requestedImages.length) return NextResponse.json({ success: false, error: "missing_image_or_prompt" }, { status: 400 });
    if (mode === "reference_to_video" && (!veo || requestedImages.length > 3 || !["veo3_lite", "veo3_fast"].includes(model))) return NextResponse.json({ success: false, error: "unsupported_reference_video_configuration" }, { status: 422 });
    if (audioUrls.length && !modelConfig.supportsAudioReference) return NextResponse.json({ success: false, error: "audio_not_supported_by_model" }, { status: 422 });
    if (audioUrls.length > 1) return NextResponse.json({ success: false, error: "too_many_audio_files" }, { status: 400 });
    if (seedance && audioUrls.some((url) => !isSupportedSeedanceReferenceAudioUrl(url, model))) {
      return NextResponse.json({ success: false, error: "unsupported_audio_format" }, { status: 415 });
    }
    if (await getUserRecentProcessingVideoTasksCount(userUuid, VIDEO_CONCURRENCY_WINDOW_MINUTES) >= 8) return NextResponse.json({ success: false, error: "video_concurrency_limit" }, { status: 429 });
    if (requestedImages.length > modelConfig.maxImages) return NextResponse.json({ success: false, error: "too_many_images" }, { status: 400 });
    const isSingleVeoFastImage = mode === "image_to_video" && veo && requestedImages.length === 1 && model === "veo3_fast";
    if (mode === "image_to_video" && veo && requestedImages.length === 1 && model !== "veo3_fast") return NextResponse.json({ success: false, error: "single_image_veo_fast_only" }, { status: 422 });
    if (mode === "image_to_video" && veo && ![1, 2].includes(requestedImages.length)) return NextResponse.json({ success: false, error: "first_last_frames_require_two_images" }, { status: 422 });
    if (mode === "image_to_video" && veo && requestedImages.length === 2 && !modelConfig.supportsStartEndFrames) return NextResponse.json({ success: false, error: "start_end_frames_not_supported" }, { status: 422 });
    const resolution = String(body.resolution || "720p");
    if (!modelConfig.resolutions.includes(resolution)) return NextResponse.json({ success: false, error: "unsupported_video_configuration" }, { status: 422 });
    if (!modelConfig.aspectRatios.includes(String(body.aspectRatio || "16:9"))) return NextResponse.json({ success: false, error: "unsupported_video_configuration" }, { status: 422 });
    const hasFirstAndLast = requestedImages.length === 2 && mode === "image_to_video" && veo;
    if (body.firstAndLastFrames === true && !hasFirstAndLast) return NextResponse.json({ success: false, error: "first_last_frames_require_two_images" }, { status: 422 });
    const defaultDuration = modelConfig.defaultDuration || "8s";
    const requestedDurationSeconds =
      Number(String(body.duration || defaultDuration).replace(/s$/i, "")) ||
      Number(defaultDuration.replace(/s$/i, ""));
    const durationSeconds = seedance
      ? Math.max(4, Math.min(15, requestedDurationSeconds))
      : grok
        ? Math.max(1, Math.min(15, Math.round(requestedDurationSeconds)))
        : (mode === "reference_to_video" || isSingleVeoFastImage ? 8 : normalizeVeoDuration(body.duration));
    const duration = `${durationSeconds}s`; const billingContext = normalizeBillingContext(body.billingContext);
    if (billingContext !== modelConfig.billingContext || !modelConfig.durations.includes(duration)) return NextResponse.json({ success: false, error: "unsupported_video_configuration" }, { status: 422 });
    const generationType = mode;
    const storedRule = await getRule(model, generationType, resolution, duration, billingContext);
    const rule = storedRule ? { ...storedRule } : null;
    if (!rule) return NextResponse.json({ success: false, error: "unsupported_video_configuration" }, { status: 422 });
    const credits = await getUserCredits(userUuid);
    const trialPolicy = getVideoTrialPolicy(
      !credits.is_recharged ? (await findUserByUuid(userUuid))?.country_code : undefined,
      Boolean(credits.is_recharged),
    );
    if (!credits.is_recharged) {
      // Veo ignores generateAudio in the provider adapter. Only Seed Fast's
      // optional audio setting is a paid upgrade; Veo's browser payload sends true.
      const paidAudioSetting = modelConfig.id === SEED_FAST_VIDEO_MODEL_ID && body.generateAudio === true;
      if (!trialPolicy || modelConfig.id !== trialPolicy.modelId || resolution !== trialPolicy.resolution || duration !== trialPolicy.duration || paidAudioSetting || body.fixedLens === true || audioUrls.length > 0 || mode === "reference_to_video") {
        return NextResponse.json({ success: false, error: "video_requires_payment" }, { status: 403 });
      }
      rule.credits_consumed = trialPolicy.credits;
    }
    console.info("[video:generate] pricing resolved", { userUuid, model, generationType, resolution, duration, billingContext, requiredCredits: rule.credits_consumed, availableCredits: credits.left_credits });
    if (credits.left_credits < rule.credits_consumed) return NextResponse.json({ success: false, error: "insufficient_credits", availableCredits: credits.left_credits, requiredCredits: rule.credits_consumed }, { status: 402 });
    const imageUrls = requestedImages.length ? await ensurePublicUrls(requestedImages, userUuid, "video-inputs") : [];
    if (mode !== "text_to_video" && !imageUrls.length) return NextResponse.json({ success: false, error: "upload_failed" }, { status: 400 });
    await applyGenerationWait(request.headers, credits, rule.credits_consumed);
    taskId = submittedTaskId() || moderatedTaskId() || getUuid();
    const apiFamily = modelConfig.apiFamily;
    await insertVideoTask(buildInitialVideoTask({
      id: taskId,
      userUuid,
      prompt: validation.value,
      generationType,
      resolution,
      duration,
      requestedModelId: modelConfig.id,
      modelType: model,
      aspectRatio: body.aspectRatio || "16:9",
      inputImageUrl: imageUrls.length ? JSON.stringify(imageUrls) : undefined,
      inputAudioUrl: audioUrls.length ? JSON.stringify(audioUrls) : undefined,
      creditsUsed: trialPolicy ? 0 : rule.credits_consumed,
      provider: "kie",
      apiFamily,
      billingContext,
      requestParams: {
        clientSubmission: videoSubmissionIdentity(request),
        trial: Boolean(trialPolicy),
        imageUrls,
        audioUrls,
        mode,
        requestedModelId: modelConfig.id,
        durationSeconds,
        firstAndLastFrames: hasFirstAndLast,
        generateAudio:
          model === KIE_SEEDANCE_1_5_PRO_MODEL
            ? body.generateAudio === true
            : body.generateAudio !== false,
        fixedLens: body.fixedLens === true,
        webSearch: body.webSearch === true,
      },
    }));
    const reservation = trialPolicy
      ? await reserveVideoTrial(taskId, userUuid, trialPolicy)
      : (await reserveGenerationCredits({ user_uuid: userUuid, credits: rule.credits_consumed, trans_no: `video-reserve:${taskId}` }) ? "reserved" : "insufficient_credits");
    if (reservation !== "reserved") {
      await updateVideoTaskStatus(taskId, VideoTaskStatus.Failed, {
        credits_used: 0, error_message: reservation,
      });
      return NextResponse.json({ success: false, error: reservation }, { status: reservation === "insufficient_credits" ? 402 : reservation === "trial_video_in_progress" ? 429 : 403 });
    }
    charged = rule.credits_consumed;
    console.info("[video:generate] credits charged and local task created", { taskId, userUuid, charged, imageCount: imageUrls.length });
    const kieImages = imageUrls.length ? await kieVideoService.uploadImagesToKieCdn(imageUrls) : undefined;
    if (grok) {
      const attemptNo = 1;
      let externalTaskId: string;
      try {
        externalTaskId = await kieGrokImagineVideoService.createTask({
          localTaskId: taskId,
          attemptNo,
          prompt: validation.value,
          imageUrl: kieImages?.[0],
          aspectRatio: body.aspectRatio || "16:9",
          resolution,
          duration: durationSeconds,
          callbackUrl: buildGrokWebhookUrl(taskId, attemptNo),
        });
      } catch (error) {
        if (error instanceof KieGrokRequestError && error.outcomeUnknown) {
          await updateVideoTaskIfStatus(taskId, VideoTaskStatus.Processing, {
            provider_error_stage: "kie_grok_primary_create_unknown",
            provider_error_message: sanitizeProviderText(error),
            provider_error_at: new Date().toISOString(),
          });
          return NextResponse.json({
            success: true,
            task_id: taskId,
            provider_task_id: null,
            status: "processing",
          });
        }
        throw error;
      }
      const activated = await updateVideoTaskIfStatus(taskId, VideoTaskStatus.Processing, {
        kie_task_id: externalTaskId,
        api_family: KIE_GROK_IMAGINE_15_API_FAMILY,
        actual_provider: "kie",
        actual_model_type: KIE_GROK_IMAGINE_15_MODEL,
        actual_api_family: KIE_GROK_IMAGINE_15_API_FAMILY,
        active_external_task_id: externalTaskId,
        active_attempt_no: attemptNo,
        provider_last_state: "processing",
        provider_next_poll_at: new Date().toISOString(),
        error_message: null,
      });
      if (activated) await appendVideoProviderAttemptEvent(taskId, {
        attemptNo,
        role: "primary",
        provider: "kie",
        apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
        model: KIE_GROK_IMAGINE_15_MODEL,
        externalTaskId,
        event: "video_attempt_created",
        status: "processing",
        trigger: "user_request",
        occurredAt: new Date().toISOString(),
      });
      console.info("[video:generate] task now processing", {
        taskId,
        userUuid,
        requestedModelId: modelConfig.id,
        providerTaskId: externalTaskId,
        apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
        attemptNo,
      });
      return NextResponse.json({
        success: true,
        task_id: taskId,
        provider_task_id: externalTaskId,
        status: "processing",
      });
    }
    const webhook = videoWebhookUrl();
    if (!/^https:\/\//i.test(webhook)) throw new Error("video_webhook_not_configured");
    const started = await startKieVideoWithInitialRetry({
      taskId,
      model,
      request: { model, prompt: validation.value, imageUrls: kieImages, audioUrls, aspectRatio: body.aspectRatio || "16:9", duration: durationSeconds, resolution, generationType: seedance ? undefined : mode === "text_to_video" ? "TEXT_2_VIDEO" : hasFirstAndLast ? "FIRST_AND_LAST_FRAMES_2_VIDEO" : "REFERENCE_2_VIDEO", webhook, generateAudio: model === KIE_SEEDANCE_1_5_PRO_MODEL ? body.generateAudio === true : body.generateAudio !== false, fixedLens: body.fixedLens === true, webSearch: body.webSearch === true },
    });
    await updateVideoTaskStatus(taskId, VideoTaskStatus.Processing, {
      kie_task_id: started.taskId,
      api_family: started.family,
      actual_provider: "kie",
      actual_model_type: model,
      actual_api_family: started.family,
      active_external_task_id: started.taskId,
      active_attempt_no: started.attemptNo,
      retry_count: Math.max(0, started.attemptNo - 1),
      provider_last_state: "processing",
      error_message: null,
    });
    await appendVideoProviderAttemptEvent(taskId, {
      attemptNo: started.attemptNo,
      role: started.attemptNo > 1 ? "retry" : "primary",
      provider: "kie",
      apiFamily: started.family,
      model,
      externalTaskId: started.taskId,
      event: "video_attempt_created",
      status: "processing",
      trigger: "user_request",
      occurredAt: new Date().toISOString(),
    });
    console.info("[video:generate] task now processing", { taskId, userUuid, providerTaskId: started.taskId, apiFamily: started.family, attemptNo: started.attemptNo });
    return NextResponse.json({ success: true, task_id: taskId, provider_task_id: started.taskId, status: "processing" });
  } catch (error) {
    const failure = providerFailure(error);
    console.error("[video:generate] initial submission failed", {
      event: "initial_provider_submission_failed",
      localTaskId: taskId,
      userUuid,
      charged,
      errorCode: failure.code,
    });
    if (taskId) {
      let task = await findVideoTaskById(taskId);
      if (!charged && task?.request_params?.trial) charged = task.credits_used || 0;
      if (task && !charged) {
        task = await updateVideoTaskStatus(task.id, VideoTaskStatus.Processing, {
          credits_used: 0,
          provider_error_stage: "credit_charge_failed",
          provider_error_at: new Date().toISOString(),
        });
      }
      if (task && charged && task.actual_api_family === "kie_veo31") {
        const handled = await handleVeoFailure({
          task,
          failedExternalTaskId: task.active_external_task_id || "",
          failureCode: failure.code,
          failureMessage: failure.message,
          source: "submission",
        });
        if (handled.outcome === "processing") {
          return NextResponse.json({
            success: true,
            task_id: taskId,
            provider_task_id:
              handled.task.active_external_task_id ||
              handled.task.kie_task_id ||
              null,
            status: "processing",
          });
        }
        return NextResponse.json(
          {
            success: false,
            error:
              handled.task.error_message ||
              stableFailureCode(failure.code, failure.message),
          },
          { status: 502 }
        );
      }
      if (
        task &&
        charged &&
        task.actual_api_family === "kie_jobs_seedance" &&
        task.model_type === KIE_SEEDANCE_1_5_PRO_MODEL
      ) {
        const handled = await handleSeedanceFailure({
          task,
          failedExternalTaskId: task.active_external_task_id || "",
          failureCode: failure.code,
          failureMessage: failure.message,
          source: "submission",
        });
        if (handled.outcome === "processing") {
          return NextResponse.json({
            success: true,
            task_id: taskId,
            provider_task_id:
              handled.task.active_external_task_id ||
              handled.task.kie_task_id ||
              null,
            status: "processing",
          });
        }
        return NextResponse.json(
          {
            success: false,
            error:
              handled.task.error_message ||
              stableFailureCode(failure.code, failure.message),
          },
          { status: 502 },
        );
      }
      if (task) {
        const errorMessage = stableFailureCode(failure.code, failure.message);
        await failVideoTaskAndRefundOnce({
          task,
          errorMessage,
          updates: {
            provider_error_code: failure.code || null,
            provider_error_message: sanitizeProviderText(failure.message),
            provider_error_stage: "initial_provider_submission_terminal_failure",
            provider_error_at: new Date().toISOString(),
          },
        });
        return NextResponse.json(
          { success: false, error: errorMessage },
          { status: 502 }
        );
      }
    }
    return NextResponse.json(
      { success: false, error: "generation_provider_failed_refunded" },
      { status: 502 }
    );
  }
}

export async function GET(request: NextRequest) {
  const userUuid = await getUserUuid();
  const taskId = request.nextUrl.searchParams.get("taskId");
  if (!userUuid) {
    return NextResponse.json(
      { success: false, error: "authentication_required" },
      { status: 401 }
    );
  }
  if (!taskId) {
    return NextResponse.json(
      { success: false, error: "missing_task_id" },
      { status: 400 }
    );
  }

  let task = await findVideoTaskById(taskId);
  if (!task || task.user_uuid !== userUuid) {
    return NextResponse.json(
      { success: false, error: "task_not_found" },
      { status: 404 }
    );
  }

  if (
    task.status === VideoTaskStatus.Failed &&
    (task.refund_status === "pending" || task.refund_status === "failed")
  ) {
    // video-fallback:refund-reconciliation-on-parent-poll
    await reconcileVideoTaskRefund(task.id);
    task = (await findVideoTaskById(task.id)) || task;
  }

  if (isKieGrokTask(task)) {
    task = await pollKieGrokFallbackTask(task, "frontend");
    return NextResponse.json({ success: true, data: task });
  }

  const hasUsableResult =
    isUsableVideoResultUrl(task.generated_video_url) ||
    isUsableVideoResultUrl(task.output_video_url);
  if (
    task.status !== VideoTaskStatus.Processing &&
    !(task.status === VideoTaskStatus.Completed && !hasUsableResult)
  ) {
    return NextResponse.json({ success: true, data: task });
  }

  const externalTaskId =
    task.active_external_task_id || task.kie_task_id || "";
  const apiFamily = task.api_family;
  if (!externalTaskId || !apiFamily) {
    return NextResponse.json({ success: true, data: task });
  }
  if (apiFamily === KIE_GROK_IMAGINE_15_API_FAMILY) {
    task = await pollKieGrokFallbackTask(task, "frontend");
    return NextResponse.json({ success: true, data: task });
  }
  if (apiFamily !== "kie_veo31" && apiFamily !== "kie_jobs_seedance") {
    // Provider status endpoints are intentionally isolated. Agnes tasks are
    // queried only through /api/agnes-video/status.
    return NextResponse.json({ success: true, data: task });
  }

  console.info("[video:poll]", {
    event: "provider_poll_started",
    localTaskId: task.id,
    userUuid,
    attemptNo: task.active_attempt_no || 1,
    provider: "kie",
    apiFamily,
    model: task.actual_model_type || task.model_type,
    externalTaskId,
  });

  try {
    const provider = await kieVideoService.getTaskStatus(
      externalTaskId,
      apiFamily
    );
    if (provider.status === "completed" && provider.urls[0]) {
      await completeVideoTaskFromProvider({
        task,
        originalUrl: provider.urls[0],
        provider: "kie",
        apiFamily,
        model: task.actual_model_type || task.model_type,
        externalTaskId,
        attemptNo: task.active_attempt_no || 1,
      });
      return NextResponse.json({
        success: true,
        data: (await findVideoTaskById(task.id)) || task,
      });
    }

    if (provider.status === "failed") {
      const message = String(provider.error || "Video generation failed");
      if (apiFamily === "kie_veo31") {
        const handled = await handleVeoFailure({
          task,
          failedExternalTaskId: externalTaskId,
          failureCode: provider.errorCode,
          failureMessage: message,
          source: "polling",
        });
        return NextResponse.json({ success: true, data: handled.task });
      }

      const handled = await handleSeedanceFailure({
        task,
        failedExternalTaskId: externalTaskId,
        failureCode: provider.errorCode,
        failureMessage: message,
        source: "polling",
      });
      return NextResponse.json({
        success: true,
        data: handled.task,
      });
    }
  } catch (error) {
    console.warn("[video:poll]", {
      event: "provider_poll_query_failed",
      localTaskId: task.id,
      userUuid,
      attemptNo: task.active_attempt_no || 1,
      provider: "kie",
      apiFamily,
      model: task.actual_model_type || task.model_type,
      externalTaskId,
      errorCode: providerFailure(error).code,
    });
  }

  return NextResponse.json({
    success: true,
    data: (await findVideoTaskById(task.id)) || task,
  });
}

export async function POST(req: NextRequest) {
  return withContentModeration(req, 'video', 'kie', generateWithoutModeration);
}
