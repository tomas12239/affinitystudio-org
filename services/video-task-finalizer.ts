import { appendVideoProviderAttemptEvent, findVideoTaskById, updateVideoTask, updateVideoTaskIfStatus } from "@/models/video-task";
import { increaseCredits, CreditsTransType } from "@/services/credit";
import { findCreditByOrderNo } from "@/models/credit";
import { getOneYearLaterTimestr } from "@/lib/time";
import { downloadAndUploadVideoToR2 } from "@/lib/video-generation-common";
import { VideoProviderAttemptEvent, VideoProviderAttemptRole, VideoTask, VideoTaskStatus } from "@/types/video-task";
import { sanitizeProviderText } from "@/services/video-fallback-observability";

const LOG_PREFIX = "[VideoTaskFinalizer]";

export async function failVideoTaskAndRefundOnce(input: {
  task: VideoTask;
  errorMessage: string;
  updates?: Partial<VideoTask>;
  attemptEvent?: VideoProviderAttemptEvent;
}) {
  const { task, errorMessage, updates, attemptEvent } = input;
  const expectedRefundCredits = task.credits_used || 0;
  const refundOrderNo = `video-refund:${task.id}`;
  const claimed = await updateVideoTaskIfStatus(task.id, VideoTaskStatus.Processing, {
    status: VideoTaskStatus.Failed,
    error_message: errorMessage,
    refund_status: expectedRefundCredits > 0 ? "pending" : "not_required",
    ...(task.fallback_status === "starting" || task.fallback_status === "processing"
      ? { fallback_status: "exhausted" }
      : {}),
    ...(updates || {}),
  });

  if (!claimed) {
    console.info(LOG_PREFIX, {
      event: "final_failure_skipped_terminal",
      localTaskId: task.id,
      currentStatus: task.status,
    });
    return reconcileVideoTaskRefund(task.id);
  }

  if (attemptEvent) await appendVideoProviderAttemptEvent(task.id, attemptEvent);

  const refundCredits = claimed.credits_used || task.credits_used || 0;
  if (refundCredits <= 0) {
    await updateVideoTask(task.id, {
      refund_status: "not_required",
      refund_attempted_at: new Date().toISOString(),
      refund_error: null,
    });
    console.warn(LOG_PREFIX, {
      event: "refund_skipped_missing_credits",
      localTaskId: task.id,
      creditsUsed: claimed.credits_used,
    });
    return { claimed: true, refunded: false };
  }

  try {
    await increaseCredits({
      trans_no: `generation_refund:video:${task.id}`,
      user_uuid: claimed.user_uuid,
      trans_type: CreditsTransType.Refund,
      credits: refundCredits,
      expired_at: getOneYearLaterTimestr(),
      order_no: refundOrderNo,
    });
    await updateVideoTask(task.id, {
      refund_status: "succeeded",
      refund_attempted_at: new Date().toISOString(),
      refund_error: null,
    });
    console.info(LOG_PREFIX, {
      event: "video_task_refunded",
      localTaskId: task.id,
      credits: refundCredits,
    });
    return { claimed: true, refunded: true };
  } catch (error) {
    const existingRefund = await findCreditByOrderNo(refundOrderNo, "refund").catch(() => undefined);
    if (existingRefund) {
      await updateVideoTask(task.id, {
        refund_status: "succeeded",
        refund_attempted_at: new Date().toISOString(),
        refund_error: null,
      });
      console.info(LOG_PREFIX, {
        event: "video_task_refund_recovered_existing",
        localTaskId: task.id,
        credits: refundCredits,
        refundOrderNo,
      });
      return { claimed: true, refunded: true };
    }
    const refundError = sanitizeProviderText(error);
    await updateVideoTask(task.id, {
      refund_status: "failed",
      refund_attempted_at: new Date().toISOString(),
      refund_error: refundError,
    }).catch(() => undefined);
    console.error(LOG_PREFIX, {
      event: "video_task_refund_failed",
      localTaskId: task.id,
      credits: refundCredits,
      refundOrderNo,
      error: refundError,
    });
    return { claimed: true, refunded: false };
  }
}

export async function reconcileVideoTaskRefund(taskId: string) {
  const task = await findVideoTaskById(taskId);
  if (!task || task.status !== VideoTaskStatus.Failed) return { claimed: false, refunded: false };
  if (task.refund_status === "succeeded" || task.refund_status === "not_required") {
    return { claimed: false, refunded: task.refund_status === "succeeded" };
  }
  const refundCredits = task.credits_used || 0;
  if (refundCredits <= 0) {
    await updateVideoTask(task.id, {
      refund_status: "not_required",
      refund_attempted_at: new Date().toISOString(),
      refund_error: null,
    });
    return { claimed: false, refunded: false };
  }
  const refundOrderNo = `video-refund:${task.id}`;
  try {
    await increaseCredits({
      trans_no: `generation_refund:video:${task.id}`,
      user_uuid: task.user_uuid,
      trans_type: CreditsTransType.Refund,
      credits: refundCredits,
      expired_at: getOneYearLaterTimestr(),
      order_no: refundOrderNo,
    });
    await updateVideoTask(task.id, {
      refund_status: "succeeded",
      refund_attempted_at: new Date().toISOString(),
      refund_error: null,
    });
    console.info(LOG_PREFIX, { event: "video_task_refund_reconciled", localTaskId: task.id, credits: refundCredits });
    return { claimed: false, refunded: true };
  } catch (error) {
    const existingRefund = await findCreditByOrderNo(refundOrderNo, "refund").catch(() => undefined);
    if (existingRefund) {
      await updateVideoTask(task.id, {
        refund_status: "succeeded",
        refund_attempted_at: new Date().toISOString(),
        refund_error: null,
      });
      return { claimed: false, refunded: true };
    }
    const refundError = sanitizeProviderText(error);
    await updateVideoTask(task.id, {
      refund_status: "failed",
      refund_attempted_at: new Date().toISOString(),
      refund_error: refundError,
    }).catch(() => undefined);
    console.error(LOG_PREFIX, {
      event: "video_task_refund_reconciliation_failed",
      localTaskId: task.id,
      refundOrderNo,
      error: refundError,
    });
    return { claimed: false, refunded: false };
  }
}

export async function completeVideoTaskFromProvider(input: {
  task: VideoTask;
  originalUrl: string;
  provider: string;
  apiFamily: string;
  model: string;
  externalTaskId: string;
  attemptNo: number;
  attemptRole?: VideoProviderAttemptRole;
  costTime?: number;
}) {
  const { gateModeratedOutput } = await import('@/lib/content-moderation-output');
  if (await gateModeratedOutput('video', input.task.id, {originalUrl:input.originalUrl,provider:input.provider,apiFamily:input.apiFamily,model:input.model,externalTaskId:input.externalTaskId,attemptNo:input.attemptNo,costTime:input.costTime})) return {completed:false};
  const { task, originalUrl, provider, apiFamily, model, externalTaskId, attemptNo, costTime } = input;
  const attemptRole =
    input.attemptRole ||
    (task.fallback_status === "starting" || task.fallback_status === "processing"
      ? "fallback"
      : attemptNo > 1
        ? "retry"
        : "primary");
  // Claim the terminal transition before doing an R2 copy. Duplicate callbacks
  // then observe a terminal task and cannot upload/finalize the same result twice.
  const completed = await updateVideoTaskIfStatus(task.id, VideoTaskStatus.Processing, {
    status: VideoTaskStatus.Completed,
    generated_video_url: originalUrl,
    output_video_url: originalUrl,
    actual_provider: provider,
    actual_model_type: model,
    actual_api_family: apiFamily,
    active_external_task_id: externalTaskId,
    active_attempt_no: attemptNo,
    fallback_status:
      attemptRole === "fallback"
        ? "succeeded"
        : task.fallback_status || "none",
    provider_last_state: "succeeded",
    provider_next_poll_at: null,
    provider_poll_failures: 0,
    cost_time: costTime,
    error_message: null,
    provider_error_code: "200",
    provider_error_message: "success",
    provider_error_stage: `${apiFamily}_completed`,
    provider_error_at: new Date().toISOString(),
    provider_error_details: {
      provider,
      apiFamily,
      model,
      externalTaskId,
      attemptNo,
      resultStoredInR2: false,
    },
  });

  if (!completed) {
    console.info(LOG_PREFIX, {
      event: "provider_success_ignored_terminal_task",
      localTaskId: task.id,
      attemptNo,
      provider,
      apiFamily,
      externalTaskId,
    });
    return { completed: false, generatedVideoUrl: originalUrl };
  }

  let generatedVideoUrl = originalUrl;
  try {
    generatedVideoUrl = await downloadAndUploadVideoToR2(
      originalUrl,
      task.user_uuid,
      task.id
    );
    await updateVideoTask(task.id, {
      generated_video_url: generatedVideoUrl,
      provider_error_details: {
        provider,
        apiFamily,
        model,
        externalTaskId,
        attemptNo,
        resultStoredInR2: true,
      },
    });
    console.info(LOG_PREFIX, {
      event: "video_r2_upload_succeeded",
      localTaskId: task.id,
      attemptNo,
      provider,
      apiFamily,
      externalTaskId,
    });
  } catch (error) {
    console.error(LOG_PREFIX, {
      event: "video_r2_upload_failed_source_preserved",
      localTaskId: task.id,
      attemptNo,
      provider,
      apiFamily,
      externalTaskId,
      error: sanitizeProviderText(error),
    });
  }

  await appendVideoProviderAttemptEvent(task.id, {
    attemptNo,
    role: attemptRole,
    provider,
    apiFamily,
    model,
    externalTaskId,
    event: "video_attempt_succeeded",
    status: "succeeded",
    occurredAt: new Date().toISOString(),
  });

  console.info(LOG_PREFIX, {
    event: "video_task_completed",
    localTaskId: task.id,
    attemptNo,
    provider,
    apiFamily,
    externalTaskId,
    resultStoredInR2: generatedVideoUrl !== originalUrl,
  });
  return { completed: true, generatedVideoUrl };
}
