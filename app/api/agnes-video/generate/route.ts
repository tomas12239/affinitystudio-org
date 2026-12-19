import { submittedTaskId } from '@/lib/generation-submission-context';
import { videoSubmissionIdentity } from "@/lib/video-submission-identity";
import { withContentModeration } from '@/lib/content-moderation';
import { moderatedTaskId } from '@/lib/moderation-context';
import { reserveGenerationCredits } from '@/services/credit';
import { canQueueAgnesError, enqueueAgnesTask } from "@/services/agnes-video-queue";
import { getVideoTrialPolicy } from "@/lib/trial-video-policy";
import { reserveVideoTrial } from "@/services/video-trial-reservation";
import { applyGenerationWait } from "@/lib/regional-delay";
import { NextRequest, NextResponse } from "next/server";

import { ensurePublicUrls } from "@/lib/image-generation-common";
import {
  findVideoModelById,
  SEED_FAST_VIDEO_MODEL_ID,
} from "@/lib/video-model-config";
import { validateKieVideoPrompt } from "@/lib/video-prompt-validation";
import { generationCountryFromHeaders, videoBrowserSignalsFromHeaders } from "@/lib/generation-content-safety";

import { getUuid } from "@/lib/hash";
import {
  findVideoTaskById,
  getUserRecentProcessingVideoTasksCount,
  insertVideoTask,
  updateVideoTask,
} from "@/models/video-task";
import { findUserByUuid } from "@/models/user";
import {
  AGNES_VIDEO_API_FAMILY,
  AGNES_VIDEO_MODEL,
  AGNES_VIDEO_PROVIDER,
  AgnesVideoRequestError,
  createAgnesVideo,
  hasAgnesVideoApiKey,
} from "@/services/agnes-video";
import {
  applyAgnesVideoStatus,
  recordAgnesTaskCreated,
} from "@/services/agnes-video-task";
import {
  ensureSeedFastTaskExecutionPath,
  handleAgnesStageFailure,
  startKieSeedanceStage,
} from "@/services/agnes-seed-fast-chain";
import { decreaseCredits, CreditsTransType, getUserCredits } from "@/services/credit";
import { getVideoCreditRule } from "@/services/video-credit-rule";
import { KIE_SEEDANCE_1_5_PRO_MODEL } from "@/services/kie-video";
import { sanitizeProviderText } from "@/services/video-fallback-observability";
import { failVideoTaskAndRefundOnce } from "@/services/video-task-finalizer";
import { buildInitialVideoTask } from "@/services/task-queue";
import { getUserUuid } from "@/services/user";
import { VideoTask, VideoTaskStatus } from "@/types/video-task";

export const runtime = "nodejs";

const VIDEO_CONCURRENCY_WINDOW_MINUTES = 15;
const AGNES_ASPECT_RATIOS = new Set(["16:9", "9:16", "1:1", "4:3", "3:4"]);

async function generateWithoutModeration(request: NextRequest) {
  const userUuid = await getUserUuid();
  if (!userUuid) {
    return NextResponse.json(
      { success: false, error: "authentication_required" },
      { status: 401 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { success: false, error: "invalid_request_body" },
      { status: 400 },
    );
  }

  let task: VideoTask | null = null;
  let charged = false;
  try {
    if (String(body.modelId || "") !== SEED_FAST_VIDEO_MODEL_ID) {
      return NextResponse.json(
        { success: false, error: "unsupported_video_model" },
        { status: 422 },
      );
    }
    const validation = validateKieVideoPrompt(body.prompt, AGNES_VIDEO_MODEL,
      generationCountryFromHeaders(request.headers), videoBrowserSignalsFromHeaders(request.headers));
    if (!validation.valid) {
      return NextResponse.json(
        { success: false, error: validation.error },
        { status: 400 },
      );
    }

    const mode = body.mode === "image_to_video" ? "image_to_video" : "text_to_video";
    const requestedImages = Array.isArray(body.imageUrls)
      ? body.imageUrls.filter(
          (value): value is string => typeof value === "string" && value.length > 0,
        )
      : [];
    const audioUrls = Array.isArray(body.audioUrls)
      ? body.audioUrls.filter((value) => typeof value === "string" && value.length > 0)
      : [];
    const resolution = String(body.resolution || "");
    const duration = String(body.duration || "");
    const aspectRatio = String(body.aspectRatio || "");
    const modelConfig = findVideoModelById(SEED_FAST_VIDEO_MODEL_ID)!;

    if (mode === "image_to_video" && !requestedImages.length) {
      return NextResponse.json(
        { success: false, error: "missing_image_or_prompt" },
        { status: 400 },
      );
    }
    if (requestedImages.length > 2) {
      return NextResponse.json(
        { success: false, error: "too_many_images" },
        { status: 400 },
      );
    }
    if (
      !modelConfig.resolutions.includes(resolution) ||
      !modelConfig.durations.includes(duration) ||
      !AGNES_ASPECT_RATIOS.has(aspectRatio) ||
      audioUrls.length > 0
    ) {
      return NextResponse.json(
        { success: false, error: "unsupported_video_configuration" },
        { status: 422 },
      );
    }

    const credits = await getUserCredits(userUuid);
    const durationSeconds = Number(duration.replace(/s$/i, ""));
    const storedRule = await getVideoCreditRule({
      model: KIE_SEEDANCE_1_5_PRO_MODEL,
      generationType: mode,
      resolution,
      duration,
      billingContext: "default",
    });
    if (!storedRule) {
      return NextResponse.json(
        { success: false, error: "unsupported_video_configuration" },
        { status: 422 },
      );
    }
    if (
      await getUserRecentProcessingVideoTasksCount(
        userUuid,
        VIDEO_CONCURRENCY_WINDOW_MINUTES,
      ) >= 8
    ) {
      return NextResponse.json(
        { success: false, error: "video_concurrency_limit" },
        { status: 429 },
      );
    }
    const trialPolicy = getVideoTrialPolicy(
      !credits.is_recharged ? (await findUserByUuid(userUuid))?.country_code : undefined,
      Boolean(credits.is_recharged),
    );
    if (!credits.is_recharged && (!trialPolicy || trialPolicy.modelId !== SEED_FAST_VIDEO_MODEL_ID || resolution !== trialPolicy.resolution || duration !== trialPolicy.duration || body.generateAudio === true || body.fixedLens === true)) {
      return NextResponse.json({ success: false, error: "video_requires_payment" }, { status: 403 });
    }
    const rule = { ...storedRule, credits_consumed: trialPolicy?.credits ?? storedRule.credits_consumed };
    if (credits.left_credits < rule.credits_consumed) {
      return NextResponse.json(
        { success: false, error: "insufficient_credits", availableCredits: credits.left_credits, requiredCredits: rule.credits_consumed },
        { status: 402 },
      );
    }

    const imageUrls = requestedImages.length
      ? await ensurePublicUrls(requestedImages, userUuid, "video-inputs")
      : [];
    if (mode === "image_to_video" && imageUrls.length !== requestedImages.length) {
      return NextResponse.json(
        { success: false, error: "upload_failed" },
        { status: 400 },
      );
    }

    await applyGenerationWait(request.headers, credits, rule.credits_consumed);
    const localTaskId = submittedTaskId() || moderatedTaskId() || getUuid();
    task = await insertVideoTask(
      buildInitialVideoTask({
        id: localTaskId,
        userUuid,
        prompt: validation.value,
        generationType: mode,
        resolution,
        duration,
        requestedModelId: SEED_FAST_VIDEO_MODEL_ID,
        modelType: AGNES_VIDEO_MODEL,
        aspectRatio,
        inputImageUrl: imageUrls.length ? JSON.stringify(imageUrls) : undefined,
        provider: AGNES_VIDEO_PROVIDER,
        apiFamily: AGNES_VIDEO_API_FAMILY,
        billingContext: "default",
        creditsUsed: trialPolicy ? 0 : rule.credits_consumed,
        requestParams: {
          clientSubmission: videoSubmissionIdentity(request),
          trial: Boolean(trialPolicy),
          mode,
          imageUrls,
          requestedModelId: SEED_FAST_VIDEO_MODEL_ID,
          audioUrls,
          durationSeconds,
          generateAudio: body.generateAudio === true,
          fixedLens: body.fixedLens === true,
        },
      }),
    );
    if (trialPolicy) {
      const reservation = await reserveVideoTrial(task.id, userUuid, trialPolicy);
      if (reservation !== "reserved") {
        await updateVideoTask(task.id, { status: VideoTaskStatus.Failed, credits_used: 0, error_message: reservation });
        return NextResponse.json({ success: false, error: reservation }, { status: reservation === "insufficient_credits" ? 402 : reservation === "trial_video_in_progress" ? 429 : 403 });
      }
      task = { ...task, credits_used: trialPolicy.credits };
    } else {
      if (moderatedTaskId()) {
        const reserved = await reserveGenerationCredits({ user_uuid: userUuid, credits: rule.credits_consumed, trans_no: `video-reserve:${task.id}` });
        if (!reserved) {
          await updateVideoTask(task.id, {status: VideoTaskStatus.Failed, credits_used: 0, error_message: 'insufficient_credits'});
          return NextResponse.json({success:false,error:'insufficient_credits'},{status:402});
        }
      } else {
        await decreaseCredits({ user_uuid: userUuid, trans_type: CreditsTransType.Generate, credits: rule.credits_consumed });
      }
    }
    charged = true;

    const agnesConfigured = hasAgnesVideoApiKey();
    if (!agnesConfigured || body.generateAudio === true || body.fixedLens === true) {
      task = await startKieSeedanceStage({
        task,
        failedExternalTaskId: "",
        reason: !agnesConfigured
          ? "agnes_unconfigured_direct_kie"
          : "agnes_capability_unsupported",
      });
      task = await ensureSeedFastTaskExecutionPath({
        task,
        reason: !agnesConfigured
          ? "agnes_unconfigured_fallback_missing_external_task_id"
          : "agnes_capability_fallback_missing_external_task_id",
      });
      return NextResponse.json({ success: true, task_id: task.id, status: task.status });
    }

    const created = await createAgnesVideo({
      beforeSubmit: async (agnesAccountId) => {
        task = await updateVideoTask(task!.id, { provider_last_state: "agnes_dispatching", provider_next_poll_at: new Date(Date.now() + 120_000).toISOString(), request_params: { ...task!.request_params, agnesAccountId } });
      },
      prompt: validation.value,
      imageUrls,
      resolution,
      aspectRatio,
      durationSeconds,
    });
    task = await recordAgnesTaskCreated({
      task,
      taskId: created.taskId,
      videoId: created.videoId,
      submissionAttempt: created.submissionAttempt,
      request: created.request,
      state: created.state,
      seconds: created.seconds,
      size: created.size,
    });
    if (created.state === "failed") {
      task = await handleAgnesStageFailure({
        task,
        failedExternalTaskId: created.videoId,
        failureMessage: created.error || "Agnes initial task failed",
      });
    } else if (created.state === "completed") {
      task = await applyAgnesVideoStatus(task, created);
    }
    task = await ensureSeedFastTaskExecutionPath({
      task,
      reason: "agnes_submission_missing_external_task_id",
    });

    return NextResponse.json({
      success: true,
      task_id: task.id,
      status: task.status,
    });
  } catch (error) {
    console.error("[AgnesVideoGenerate]", {
      event: "submission_failed",
      localTaskId: task?.id,
      userUuid,
      providerStatus:
        error instanceof AgnesVideoRequestError ? error.status : undefined,
      outcomeUnknown:
        error instanceof AgnesVideoRequestError ? error.outcomeUnknown : false,
      error: sanitizeProviderText(error),
    });
    if (task) {
      if (!charged && task.request_params?.trial) {
        task = (await findVideoTaskById(task.id)) || task;
        charged = (task.credits_used || 0) > 0;
      }
      if (!charged) {
        task = await updateVideoTask(task.id, { credits_used: 0 });
      }
      if (charged && canQueueAgnesError(error)) {
        task = await enqueueAgnesTask(task, error);
        return NextResponse.json({ success: true, task_id: task.id, status: task.status, queued: true });
      }
      if (charged && error instanceof AgnesVideoRequestError && (error.outcomeUnknown || error.status === 429)) {
        await failVideoTaskAndRefundOnce({ task, errorMessage: "generation_provider_failed_refunded", updates: {
          provider_error_code: error.outcomeUnknown ? "submission_outcome_unknown" : "agnes_accounts_rate_limited",
          provider_error_stage: "agnes_submission_stopped",
          provider_error_message: sanitizeProviderText(error),
        } });
        return NextResponse.json({ success: false, error: "generation_provider_failed_refunded" }, { status: error.status === 429 ? 429 : 502 });
      }
      if (charged) {
        task = await handleAgnesStageFailure({
          task,
          failedExternalTaskId: task.active_external_task_id || "",
          failureCode:
            error instanceof AgnesVideoRequestError && error.status
              ? String(error.status)
              : undefined,
          failureMessage: sanitizeProviderText(error),
          retryAfterMs:
            error instanceof AgnesVideoRequestError
              ? error.retryAfterMs
              : undefined,
          retryable:
            error instanceof AgnesVideoRequestError
              ? ![400, 401, 404, 422].includes(error.status || 0) && !error.outcomeUnknown
              : true,
        });
        task = await ensureSeedFastTaskExecutionPath({
          task,
          reason: "agnes_error_recovery_missing_external_task_id",
        });
        return NextResponse.json({ success: true, task_id: task.id, status: task.status });
      }
      await failVideoTaskAndRefundOnce({ task, errorMessage: "generation_provider_failed_refunded" });
    }
    return NextResponse.json(
      { success: false, error: "generation_provider_failed_refunded" },
      { status: 502 },
    );
  }
}

export async function POST(req: NextRequest) {
  return withContentModeration(req, 'video', 'agnes', generateWithoutModeration);
}
