import { NextRequest, NextResponse } from "next/server";

import { findVideoTaskById } from "@/models/video-task";
import {
  AGNES_VIDEO_API_FAMILY,
  AGNES_VIDEO_PROVIDER,
  normalizeAgnesVideoStatus,
} from "@/services/agnes-video";
import { applyAgnesVideoStatus } from "@/services/agnes-video-task";
import { handleAgnesStageFailure } from "@/services/agnes-seed-fast-chain";
import { verifyAgnesVideoWebhookTask } from "@/services/agnes-video-webhook-signing";
import { sanitizeProviderText } from "@/services/video-fallback-observability";
import { VideoTaskStatus } from "@/types/video-task";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ taskId: string; token: string }> },
) {
  const { taskId, token } = await context.params;
  if (!verifyAgnesVideoWebhookTask(taskId, token)) {
    return NextResponse.json(
      { success: false, error: "invalid_signature" },
      { status: 401 },
    );
  }

  try {
    const payload = (await request.json()) as Record<string, unknown>;
    const task = await findVideoTaskById(taskId);
    if (!task) {
      return NextResponse.json({ success: true, ignored: "task_not_found" });
    }
    if (task.status !== VideoTaskStatus.Processing) {
      return NextResponse.json({ success: true, ignored: "terminal" });
    }
    if (
      task.actual_provider !== AGNES_VIDEO_PROVIDER ||
      task.actual_api_family !== AGNES_VIDEO_API_FAMILY
    ) {
      return NextResponse.json({ success: true, ignored: "wrong_provider" });
    }

    const providerStatus = normalizeAgnesVideoStatus(payload);
    const storedAgnesTaskId =
      typeof task.request_params?.agnesTaskId === "string"
        ? task.request_params.agnesTaskId
        : undefined;
    if (
      providerStatus.videoId &&
      ![task.active_external_task_id, storedAgnesTaskId].includes(
        providerStatus.videoId,
      )
    ) {
      return NextResponse.json({ success: true, ignored: "stale_task" });
    }
    if (
      providerStatus.state === "failed" ||
      (providerStatus.state === "completed" && !providerStatus.url)
    ) {
      await handleAgnesStageFailure({
        task,
        failedExternalTaskId:
          task.active_external_task_id || providerStatus.videoId || "",
        failureCode:
          providerStatus.state === "failed"
            ? "agnes_failed"
            : "missing_result_url",
        failureMessage: providerStatus.error || "Agnes generation failed",
      });
    } else {
      await applyAgnesVideoStatus(task, providerStatus);
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[AgnesVideoWebhook]", {
      event: "webhook_processing_failed",
      localTaskId: taskId,
      error: sanitizeProviderText(error),
    });
    return NextResponse.json(
      { success: false, error: "webhook_processing_failed" },
      { status: 500 },
    );
  }
}
