import { NextRequest, NextResponse } from "next/server";

import {
  findVideoTaskById,
} from "@/models/video-task";
import {
  AGNES_VIDEO_API_FAMILY,
  AGNES_VIDEO_PROVIDER,
} from "@/services/agnes-video";
import {
  ensureSeedFastTaskExecutionPath,
  handleKieSeedanceStageFailure,
  VIDEO_UNTRACKED_START_GRACE_MS,
} from "@/services/agnes-seed-fast-chain";
import { kieVideoService } from "@/services/kie-video";
import { isKieGrokTask } from "@/services/video-provider-fallback";
import { pollKieGrokFallbackTask } from "@/services/video-fallback-poller";
import { sanitizeProviderText } from "@/services/video-fallback-observability";
import { pollAgnesVideoTask } from "@/services/agnes-video-reconciler";
import {
  completeVideoTaskFromProvider,
  reconcileVideoTaskRefund,
} from "@/services/video-task-finalizer";
import { getUserUuid } from "@/services/user";
import { VideoTaskStatus } from "@/types/video-task";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const userUuid = await getUserUuid();
  if (!userUuid) {
    return NextResponse.json(
      { success: false, error: "authentication_required" },
      { status: 401 },
    );
  }
  const taskId = request.nextUrl.searchParams.get("taskId");
  if (!taskId) {
    return NextResponse.json(
      { success: false, error: "missing_task_id" },
      { status: 400 },
    );
  }

  let task = await findVideoTaskById(taskId);
  if (!task || task.user_uuid !== userUuid) {
    return NextResponse.json(
      { success: false, error: "task_not_found" },
      { status: 404 },
    );
  }
  if (task.requested_model_id !== "seed-fast-video-1-0") {
    return NextResponse.json(
      { success: false, error: "task_not_found" },
      { status: 404 },
    );
  }

  if (
    task.status === VideoTaskStatus.Failed &&
    (task.refund_status === "pending" || task.refund_status === "failed")
  ) {
    await reconcileVideoTaskRefund(task.id);
    task = (await findVideoTaskById(task.id)) || task;
  }
  if (task.status !== VideoTaskStatus.Processing) {
    return NextResponse.json({ success: true, data: task });
  }

  if (isKieGrokTask(task)) {
    task = await pollKieGrokFallbackTask(task, "frontend");
    return NextResponse.json({ success: true, data: task });
  }

  if (
    task.actual_provider === "kie" &&
    task.actual_api_family === "kie_jobs_seedance"
  ) {
    const externalTaskId = task.active_external_task_id || task.kie_task_id || "";
    if (!externalTaskId) {
      task = await ensureSeedFastTaskExecutionPath({
        task,
        reason: "kie_fallback_missing_external_task_id",
        graceMs: VIDEO_UNTRACKED_START_GRACE_MS,
      });
      return NextResponse.json({ success: true, data: task });
    }
    try {
      const provider = await kieVideoService.getTaskStatus(
        externalTaskId,
        "kie_jobs_seedance",
      );
      if (provider.status === "completed") {
        if (provider.urls[0]) {
          await completeVideoTaskFromProvider({
            task,
            originalUrl: provider.urls[0],
            provider: "kie",
            apiFamily: "kie_jobs_seedance",
            model: task.actual_model_type || task.model_type,
            externalTaskId,
            attemptNo: task.active_attempt_no || 1,
          });
        } else {
          task = await handleKieSeedanceStageFailure({
            task,
            failedExternalTaskId: externalTaskId,
            failureCode: "missing_result_url",
            failureMessage: "Seedance completed without a video URL",
            source: "polling",
          });
        }
      } else if (provider.status === "failed") {
        task = await handleKieSeedanceStageFailure({
          task,
          failedExternalTaskId: externalTaskId,
          failureCode: provider.errorCode,
          failureMessage: String(provider.error || "Seedance generation failed"),
          source: "polling",
        });
      }
    } catch (error) {
      console.warn("[SeedFastChain] KIE status query failed", {
        localTaskId: task.id,
        error: sanitizeProviderText(error),
      });
    }
    return NextResponse.json({
      success: true,
      data: (await findVideoTaskById(task.id)) || task,
    });
  }

  if (
    task.actual_provider !== AGNES_VIDEO_PROVIDER ||
    task.actual_api_family !== AGNES_VIDEO_API_FAMILY
  ) {
    return NextResponse.json({ success: true, data: task });
  }

  const videoId = task.active_external_task_id;
  if (!videoId) {
    task = await ensureSeedFastTaskExecutionPath({
      task,
      reason: "agnes_poll_missing_external_task_id",
      graceMs: VIDEO_UNTRACKED_START_GRACE_MS,
    });
    return NextResponse.json({ success: true, data: task });
  }

  task = await pollAgnesVideoTask(task, "frontend");

  return NextResponse.json({ success: true, data: task });
}
