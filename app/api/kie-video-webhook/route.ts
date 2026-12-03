import { NextRequest, NextResponse } from "next/server";
import {
  findVideoTaskById,
  findVideoTaskByKieTaskId,
  updateVideoTaskIfStatus,
} from "@/models/video-task";
import { VideoTask, VideoTaskStatus } from "@/types/video-task";
import {
  extractKieVideoResultUrls,
  kieVideoService,
  KIE_SEEDANCE_1_5_PRO_MODEL,
} from "@/services/kie-video";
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
import { tryStartKieGrokFallback } from "@/services/video-provider-fallback";
import {
  completeVideoTaskFromProvider,
  failVideoTaskAndRefundOnce,
  reconcileVideoTaskRefund,
} from "@/services/video-task-finalizer";
import { sanitizeProviderText } from "@/services/video-fallback-observability";

import {
  getKieVideoCallbackCode,
  getKieVideoCallbackState,
} from "@/services/kie-video-callback-payload";
export const runtime = "nodejs";

function providerError(body: any) {
  const code = getKieVideoCallbackCode(body);
  const message = String(
    body?.data?.failMsg ||
      body?.data?.errorMessage ||
      body?.data?.error ||
      body?.msg ||
      "Video generation failed"
  );
  return { code, message };
}

function stableFailureCode(code: unknown, message: string) {
  const failureClass = classifyKieVeoFailure(code, message);
  if (isTransientKieVeoFailureClass(failureClass)) {
    return "generation_provider_temporarily_failed_refunded";
  }
  if (/invalid response|missing result|no result|malformed/i.test(message)) {
    return "generation_provider_invalid_response_refunded";
  }
  if (/processing|post-process|download|upload/i.test(message)) {
    return "generation_processing_failed_refunded";
  }
  return "generation_provider_failed_refunded";
}

async function currentTask(task: VideoTask) {
  return (await findVideoTaskById(task.id)) || task;
}

async function handleVeoFailure(
  task: VideoTask,
  externalTaskId: string,
  code: unknown,
  message: string
) {
  let failureCode = code;
  let failureMessage = message;
  let failureClass = classifyKieVeoFailure(failureCode, failureMessage);
  let activeTask = await currentTask(task);

  if (
    isTransientKieVeoFailureClass(failureClass) &&
    getVeoRetryAttemptCount(activeTask) < 2
  ) {
    try {
      await submitKieVeoRetryUntilAccepted({
        task: activeTask,
        failedExternalTaskId: externalTaskId,
        failureCode,
        failureMessage,
        source: "webhook",
      });
      return;
    } catch (error) {
      const retryFailure = getKieVeoRetryFailure(error);
      if (retryFailure) {
        failureCode = retryFailure.code;
        failureMessage = retryFailure.message;
        failureClass = retryFailure.failureClass;
      }
      console.warn("[video:webhook]", {
        event: "veo_retry_chain_exhausted",
        localTaskId: activeTask.id,
        attemptNo: activeTask.active_attempt_no,
        provider: "kie",
        apiFamily: "kie_veo31",
        model: activeTask.actual_model_type || activeTask.model_type,
        externalTaskId,
        failureClass,
        error: sanitizeProviderText(error),
      });
      activeTask = await currentTask(activeTask);
    }
  }

  if (
    failureClass === "audio_generation_failed" ||
    (isTransientKieVeoFailureClass(failureClass) &&
      getVeoRetryAttemptCount(activeTask) >= 2)
  ) {
    const fallback = await tryStartKieGrokFallback({
      task: activeTask,
      failedExternalTaskId: externalTaskId,
      failureCode,
      failureMessage,
      source: "webhook",
    });
    if (
      fallback.outcome === "started" ||
      fallback.outcome === "already_started" ||
      fallback.outcome === "veo_retry_active"
    ) {
      return;
    }
  }

  const stableError = stableFailureCode(failureCode, failureMessage);
  await failVideoTaskAndRefundOnce({
    task: activeTask,
    errorMessage: stableError,
    updates: {
      provider_error_code: String(failureCode || "") || null,
      provider_error_message: sanitizeProviderText(failureMessage),
      provider_error_stage: "kie_veo_callback_terminal_failure",
      provider_error_at: new Date().toISOString(),
      provider_error_details: {
        provider: "kie",
        apiFamily: "kie_veo31",
        externalTaskId,
        attemptNo: activeTask.active_attempt_no || 1,
        failureClass,
      },
    },
    attemptEvent: {
      attemptNo: activeTask.active_attempt_no || 1,
      role:
        (activeTask.active_attempt_no || 1) > 1 ? "retry" : "primary",
      provider: "kie",
      apiFamily: "kie_veo31",
      model: activeTask.actual_model_type || activeTask.model_type,
      externalTaskId,
      event: "video_attempt_failed",
      status: "failed",
      errorCode: String(failureCode || "") || undefined,
      errorMessage: sanitizeProviderText(failureMessage),
      occurredAt: new Date().toISOString(),
    },
  });
}

async function handleSeedanceFailure(
  task: VideoTask,
  externalTaskId: string,
  code: unknown,
  message: string,
) {
  let failureCode = code;
  let failureMessage = message;
  let failureClass = classifyKieVeoFailure(failureCode, failureMessage);
  let activeTask = await currentTask(task);

  if (
    isTransientKieVeoFailureClass(failureClass) &&
    getKieVideoRetryAttemptCount(activeTask) < 2
  ) {
    try {
      await submitKieVideoRetryUntilAccepted({
        task: activeTask,
        failedExternalTaskId: externalTaskId,
        failureCode,
        failureMessage,
        source: "webhook",
      });
      return;
    } catch (error) {
      const retryFailure = getKieVeoRetryFailure(error);
      if (retryFailure) {
        failureCode = retryFailure.code;
        failureMessage = retryFailure.message;
        failureClass = retryFailure.failureClass;
      }
      console.warn("[video:webhook]", {
        event: "seedance_retry_chain_exhausted",
        localTaskId: activeTask.id,
        attemptNo: activeTask.active_attempt_no,
        provider: "kie",
        apiFamily: "kie_jobs_seedance",
        model: activeTask.actual_model_type || activeTask.model_type,
        externalTaskId,
        failureClass,
        error: sanitizeProviderText(error),
      });
      activeTask = await currentTask(activeTask);
    }
  }

  if (
    activeTask.model_type === KIE_SEEDANCE_1_5_PRO_MODEL &&
    (failureClass === "audio_generation_failed" ||
      isTransientKieVeoFailureClass(failureClass))
  ) {
    const fallback = await tryStartKieGrokFallback({
      task: activeTask,
      failedExternalTaskId: externalTaskId,
      failureCode,
      failureMessage,
      source: "webhook",
    });
    if (
      fallback.outcome === "started" ||
      fallback.outcome === "already_started" ||
      fallback.outcome === "veo_retry_active"
    ) {
      return;
    }
  }

  const stableError = stableFailureCode(failureCode, failureMessage);
  await failVideoTaskAndRefundOnce({
    task: activeTask,
    errorMessage: stableError,
    updates: {
      provider_error_code: String(failureCode || "") || null,
      provider_error_message: sanitizeProviderText(failureMessage),
      provider_error_stage: "kie_seedance_callback_terminal_failure",
      provider_error_at: new Date().toISOString(),
      provider_error_details: {
        provider: "kie",
        apiFamily: "kie_jobs_seedance",
        externalTaskId,
        attemptNo: activeTask.active_attempt_no || 1,
        retryAttempts: getKieVideoRetryAttemptCount(activeTask),
        failureClass,
      },
    },
    attemptEvent: {
      attemptNo: activeTask.active_attempt_no || 1,
      role: (activeTask.active_attempt_no || 1) > 1 ? "retry" : "primary",
      provider: "kie",
      apiFamily: "kie_jobs_seedance",
      model: activeTask.actual_model_type || activeTask.model_type,
      externalTaskId,
      event: "video_attempt_failed",
      status: "failed",
      errorCode: String(failureCode || "") || undefined,
      errorMessage: sanitizeProviderText(failureMessage),
      occurredAt: new Date().toISOString(),
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    let body = await request.json();
    const externalTaskId = String(
      body?.data?.taskId || body?.data?.task_id || body?.taskId || ""
    );
    if (!externalTaskId) return NextResponse.json({ ok: true });

    const task = await findVideoTaskByKieTaskId(externalTaskId);
    if (!task) {
      console.warn("[video:webhook]", {
        event: "callback_task_not_found",
        externalTaskId,
      });
      return NextResponse.json({ ok: true });
    }

    if (
      task.status === VideoTaskStatus.Completed ||
      task.status === VideoTaskStatus.Failed ||
      task.status === VideoTaskStatus.Canceled
    ) {
      if (
        task.status === VideoTaskStatus.Failed &&
        (task.refund_status === "pending" || task.refund_status === "failed")
      ) {
        await reconcileVideoTaskRefund(task.id);
      }
      return NextResponse.json({ ok: true });
    }

    if (
      task.active_external_task_id &&
      task.active_external_task_id !== externalTaskId
    ) {
      console.info("[video:webhook]", {
        event: "callback_skipped_stale_attempt",
        localTaskId: task.id,
        attemptNo: task.active_attempt_no,
        provider: "kie",
        apiFamily: task.actual_api_family || task.api_family,
        model: task.actual_model_type || task.model_type,
        externalTaskId,
        activeExternalTaskId: task.active_external_task_id,
      });
      return NextResponse.json({ ok: true });
    }

    let status = getKieVideoCallbackState(body);
    const urls = extractKieVideoResultUrls(body);
    const apiFamily = task.actual_api_family || task.api_family || "kie_veo31";
    const attemptNo = task.active_attempt_no || 1;

    // kie-video-callback-finalization:v1
    // Veo callbacks are terminal. Confirm unknown provider shapes immediately
    // instead of depending on a browser tab to continue polling.
    if (
      status === "processing" &&
      (apiFamily === "kie_veo31" || apiFamily === "kie_jobs_seedance")
    ) {
      const provider = await kieVideoService.getTaskStatus(
        externalTaskId,
        apiFamily,
      );
      if (provider.status === "completed") {
        status = "completed";
        if (provider.urls[0]) urls.unshift(provider.urls[0]);
      }
      if (provider.status === "failed") {
        status = "failed";
        body = {
          ...body,
          code: provider.errorCode || body?.code,
          msg: provider.error || body?.msg,
        };
      }
      if (provider.status === "processing") {
        console.warn("[video:webhook]", {
          event: "callback_terminal_state_unresolved",
          localTaskId: task.id,
          attemptNo,
          provider: "kie",
          apiFamily,
          externalTaskId,
        });
        return NextResponse.json({ ok: false }, { status: 503 });
      }
    }

    console.info("[video:webhook]", {
      event: "callback_received",
      localTaskId: task.id,
      attemptNo,
      provider: "kie",
      apiFamily,
      model: task.actual_model_type || task.model_type,
      externalTaskId,
      normalizedStatus: status,
      resultUrlCount: urls.length,
    });

    if (status === "completed" && urls[0]) {
      await completeVideoTaskFromProvider({
        task,
        originalUrl: urls[0],
        provider: "kie",
        apiFamily,
        model: task.actual_model_type || task.model_type,
        externalTaskId,
        attemptNo,
      });
      return NextResponse.json({ ok: true });
    }

    if (status === "failed") {
      const error = providerError(body);
      if (apiFamily === "kie_veo31") {
        await handleVeoFailure(task, externalTaskId, error.code, error.message);
      } else {
        await handleSeedanceFailure(
          task,
          externalTaskId,
          error.code,
          error.message,
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (status === "completed" && !urls[0]) {
      await failVideoTaskAndRefundOnce({
        task,
        errorMessage: "generation_provider_invalid_response_refunded",
        updates: {
          provider_error_code: "missing_result_url",
          provider_error_message: "Provider callback completed without a video URL",
          provider_error_stage: `${apiFamily}_callback_invalid_success`,
          provider_error_at: new Date().toISOString(),
        },
      });
      return NextResponse.json({ ok: true });
    }

    await updateVideoTaskIfStatus(task.id, VideoTaskStatus.Processing, {
      provider_last_state: "processing",
      provider_error_stage: `${apiFamily}_callback_processing`,
      provider_error_at: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[video:webhook]", {
      event: "callback_handler_failed",
      error: sanitizeProviderText(error),
    });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
