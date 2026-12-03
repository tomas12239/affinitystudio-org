import { NextRequest, NextResponse } from "next/server";
import {
  activateVideoFallback,
  appendVideoProviderAttemptEvent,
  findVideoTaskByActiveExternalTaskId,
  findVideoTaskById,
  updateVideoTaskIfStatus,
} from "@/models/video-task";
import {
  KIE_GROK_IMAGINE_15_API_FAMILY,
  KIE_GROK_IMAGINE_15_MODEL,
  parseKieGrokTaskResult,
} from "@/services/kie-grok-imagine-video";
import {
  retryKieGrokFallback,
  verifyGrokFallbackCallback,
} from "@/services/video-provider-fallback";
import {
  completeVideoTaskFromProvider,
  failVideoTaskAndRefundOnce,
  reconcileVideoTaskRefund,
} from "@/services/video-task-finalizer";
import { VideoProviderAttemptRole, VideoTaskStatus } from "@/types/video-task";
import { sanitizeProviderText } from "@/services/video-fallback-observability";

export const runtime = "nodejs";

const LOG_PREFIX = "[GrokImagine15Webhook]";

function truncate(value: unknown, maxLength = 500) {
  return sanitizeProviderText(value, maxLength);
}

export async function handleGrokImagine15Webhook(
  request: NextRequest,
  identity?: { taskId: string; attemptNo: string; token: string }
) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "invalid_json" }, { status: 400 });
  }

  const parsed = parseKieGrokTaskResult(body);
  const localTaskId = identity?.taskId || request.nextUrl.searchParams.get("taskId") || "";
  const attemptNo = Number(identity?.attemptNo || request.nextUrl.searchParams.get("attemptNo") || "0");
  const token = identity?.token || request.nextUrl.searchParams.get("token") || "";

  if (!localTaskId || !Number.isInteger(attemptNo) || attemptNo <= 0) {
    console.warn(LOG_PREFIX, {
      event: "callback_missing_identity",
      externalTaskId: parsed.externalTaskId,
      hasLocalTaskId: Boolean(localTaskId),
      attemptNo,
    });
    return NextResponse.json({ success: false, error: "missing_callback_identity" }, { status: 400 });
  }

  let signatureValid = false;
  try {
    signatureValid = verifyGrokFallbackCallback(localTaskId, attemptNo, token);
  } catch (error) {
    console.error(LOG_PREFIX, {
      event: "callback_signature_check_failed",
      localTaskId,
      attemptNo,
      error: sanitizeProviderText(error),
    });
  }
  if (!signatureValid) {
    console.warn(LOG_PREFIX, {
      event: "callback_signature_rejected",
      localTaskId,
      attemptNo,
      externalTaskId: parsed.externalTaskId,
    });
    return NextResponse.json({ success: false, error: "invalid_callback_signature" }, { status: 401 });
  }

  const task =
    (await findVideoTaskById(localTaskId)) ||
    (parsed.externalTaskId
      ? await findVideoTaskByActiveExternalTaskId(parsed.externalTaskId)
      : undefined);
  if (!task) {
    console.error(LOG_PREFIX, {
      event: "callback_task_not_found",
      localTaskId,
      attemptNo,
      externalTaskId: parsed.externalTaskId,
    });
    return NextResponse.json({ success: false, error: "task_not_found" }, { status: 404 });
  }

  const attemptRole: VideoProviderAttemptRole =
    task.fallback_status === "starting" || task.fallback_status === "processing"
      ? "fallback"
      : "primary";

  console.info(LOG_PREFIX, {
    event: "callback_received",
    localTaskId: task.id,
    attemptNo,
    activeAttemptNo: task.active_attempt_no,
    externalTaskId: parsed.externalTaskId,
    activeExternalTaskId: task.active_external_task_id,
    providerState: parsed.rawState,
    normalizedStatus: parsed.status,
    currentStatus: task.status,
    fallbackStatus: task.fallback_status,
  });

  if (task.status === VideoTaskStatus.Completed || task.status === VideoTaskStatus.Failed) {
    console.info(LOG_PREFIX, {
      event: "callback_skipped_terminal_task",
      localTaskId: task.id,
      attemptNo,
      currentStatus: task.status,
    });
    if (
      task.status === VideoTaskStatus.Failed &&
      (task.refund_status === "pending" || task.refund_status === "failed")
    ) {
      await reconcileVideoTaskRefund(task.id);
    }
    return NextResponse.json({ success: true });
  }

  if (task.active_attempt_no !== attemptNo) {
    console.info(LOG_PREFIX, {
      event: "callback_skipped_stale_attempt",
      localTaskId: task.id,
      attemptNo,
      activeAttemptNo: task.active_attempt_no,
      externalTaskId: parsed.externalTaskId,
    });
    return NextResponse.json({ success: true });
  }

  if (
    task.active_external_task_id &&
    parsed.externalTaskId &&
    task.active_external_task_id !== parsed.externalTaskId
  ) {
    console.info(LOG_PREFIX, {
      event: "callback_skipped_external_task_mismatch",
      localTaskId: task.id,
      attemptNo,
      externalTaskId: parsed.externalTaskId,
      activeExternalTaskId: task.active_external_task_id,
    });
    return NextResponse.json({ success: true });
  }

  let activeTask = task;
  if (task.fallback_status === "starting" && parsed.externalTaskId) {
    const activated = await activateVideoFallback({
      taskId: task.id,
      attemptNo,
      externalTaskId: parsed.externalTaskId,
      diagnostics: {
        provider_error_stage: "kie_grok_callback_recovered_create",
        provider_error_at: new Date().toISOString(),
      },
    });
    if (activated) activeTask = activated;
  }
  if (
    attemptRole === "primary" &&
    !task.active_external_task_id &&
    parsed.externalTaskId
  ) {
    const recovered = await updateVideoTaskIfStatus(
      task.id,
      VideoTaskStatus.Processing,
      {
        kie_task_id: parsed.externalTaskId,
        actual_provider: "kie",
        actual_model_type: KIE_GROK_IMAGINE_15_MODEL,
        actual_api_family: KIE_GROK_IMAGINE_15_API_FAMILY,
        active_external_task_id: parsed.externalTaskId,
        active_attempt_no: attemptNo,
        provider_next_poll_at: new Date().toISOString(),
        provider_error_stage: "kie_grok_primary_callback_recovered_create",
        provider_error_at: new Date().toISOString(),
      }
    );
    if (recovered) activeTask = recovered;
  }

  if (parsed.status === "waiting" || parsed.status === "processing") {
    await updateVideoTaskIfStatus(activeTask.id, VideoTaskStatus.Processing, {
      ...(attemptRole === "fallback" ? { fallback_status: "processing" as const } : {}),
      provider_last_state: parsed.rawState || "processing",
      provider_error_stage: "kie_grok_callback_processing",
      provider_error_at: new Date().toISOString(),
    });
    return NextResponse.json({ success: true });
  }

  if (parsed.status === "succeeded") {
    const originalUrl = parsed.videoUrls[0];
    if (!originalUrl) {
      const retried = await retryKieGrokFallback({
        task: activeTask,
        failureCode: "missing_result_url",
        failureMessage: "Grok callback succeeded without a video URL",
      });
      if (retried) return NextResponse.json({ success: true });
      await failVideoTaskAndRefundOnce({
        task: activeTask,
        errorMessage: "generation_processing_failed_refunded",
        updates: {
          ...(attemptRole === "fallback" ? { fallback_status: "exhausted" as const } : {}),
          provider_error_code: "missing_result_url",
          provider_error_message: "Grok callback succeeded without a video URL",
          provider_error_stage: "kie_grok_callback_invalid_success",
          provider_error_at: new Date().toISOString(),
        },
        attemptEvent: {
          attemptNo,
          role: attemptRole,
          provider: "kie",
          apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
          model: KIE_GROK_IMAGINE_15_MODEL,
          externalTaskId: parsed.externalTaskId,
          event: "video_attempt_failed",
          status: "failed",
          errorCode: "missing_result_url",
          errorMessage: "Provider success did not include a video URL",
          occurredAt: new Date().toISOString(),
        },
      });
      return NextResponse.json({ success: true });
    }

    await completeVideoTaskFromProvider({
      task: activeTask,
      originalUrl,
      provider: "kie",
      apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
      model: KIE_GROK_IMAGINE_15_MODEL,
      externalTaskId: parsed.externalTaskId || activeTask.active_external_task_id || "unknown",
      attemptNo,
      attemptRole,
      costTime: parsed.costTime,
    });
    return NextResponse.json({ success: true });
  }

  const failureMessage = parsed.errorMessage || "Grok Imagine video generation failed";
  const retried = await retryKieGrokFallback({
    task: activeTask,
    failureCode: parsed.errorCode,
    failureMessage,
  });
  if (retried) return NextResponse.json({ success: true });
  await failVideoTaskAndRefundOnce({
    task: activeTask,
    errorMessage: "generation_provider_failed_refunded",
    updates: {
      ...(attemptRole === "fallback" ? { fallback_status: "exhausted" as const } : {}),
      provider_error_code: parsed.errorCode || "grok_failed",
      provider_error_message: truncate(failureMessage),
      provider_error_stage: "kie_grok_callback_failed",
      provider_error_at: new Date().toISOString(),
      provider_error_details: {
        provider: "kie",
        apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
        model: KIE_GROK_IMAGINE_15_MODEL,
        externalTaskId: parsed.externalTaskId,
        attemptNo,
        rawState: parsed.rawState,
      },
    },
    attemptEvent: {
      attemptNo,
      role: attemptRole,
      provider: "kie",
      apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
      model: KIE_GROK_IMAGINE_15_MODEL,
      externalTaskId: parsed.externalTaskId,
      event: "video_attempt_failed",
      status: "failed",
      errorCode: parsed.errorCode,
      errorMessage: truncate(failureMessage),
      occurredAt: new Date().toISOString(),
    },
  });

  return NextResponse.json({ success: true });
}
