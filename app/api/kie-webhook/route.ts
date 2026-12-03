import { NextRequest, NextResponse } from "next/server";

import {
  findImageGenerationByExternalTaskId,
  findImageGenerationByKieTaskId,
  ImageGenerationStatus,
} from "@/models/image-generation";
import { parseKieImageProviderPayload } from "@/lib/image-provider-adapters";
import {
  handleKieFailure,
  requestParamsFromRecord,
} from "@/lib/grsai-kie-image-fallback";
import { completeImageGenerationFromProvider } from "@/lib/image-generation-finalizer";
import { verifySignedKieImageWebhookUrl } from "@/services/kie-image-webhook-signing";

// Compatibility callback for direct KIE image requests. GRS-AI -> KIE
// fallback uses the separate signed callback route.
export async function POST(req: NextRequest) {
  try {
    if (!verifySignedKieImageWebhookUrl(req.nextUrl)) {
      return NextResponse.json(
        { success: false, error: "invalid_callback_signature" },
        { status: 401 },
      );
    }
    const body = await req.json();
    const providerData = body?.data || {};
    const taskId = providerData?.taskId ? String(providerData.taskId) : "";
    if (!taskId) {
      return NextResponse.json(
        { success: false, error: "missing_task_id" },
        { status: 400 }
      );
    }

    const record =
      (await findImageGenerationByExternalTaskId(taskId).catch(() => undefined)) ||
      (await findImageGenerationByKieTaskId(taskId));
    if (!record) {
      return NextResponse.json({ success: true, ignored: "record_not_found" });
    }
    if (
      record.status === ImageGenerationStatus.Completed ||
      record.status === ImageGenerationStatus.Failed
    ) {
      return NextResponse.json({ success: true, ignored: "terminal" });
    }
    if (
      record.active_external_task_id &&
      record.active_external_task_id !== taskId
    ) {
      return NextResponse.json({ success: true, ignored: "stale_task" });
    }

    const status = parseKieImageProviderPayload(
      providerData,
      body?.msg || body?.message
    );
    if (status.status === "processing") {
      return NextResponse.json({ success: true });
    }
    if (status.status === "succeeded") {
      const params = requestParamsFromRecord(record);
      await completeImageGenerationFromProvider({
        record: {
          ...record,
          actual_provider: record.actual_provider || "kie",
          active_external_task_id: record.active_external_task_id || taskId,
        },
        provider: "kie",
        model: record.actual_model || record.model || params.kieFallbackModel,
        attemptNo: record.active_attempt_no || 1,
        externalTaskId: taskId,
        originalUrl: status.resultUrl,
        costTime: status.costTime,
        source: "webhook",
      });
      return NextResponse.json({ success: true });
    }

    await handleKieFailure({
      record: {
        ...record,
        actual_provider: record.actual_provider || "kie",
        active_external_task_id: record.active_external_task_id || taskId,
      },
      externalTaskId: taskId,
      status,
      source: "webhook",
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[kie-webhook] processing failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { success: false, error: "webhook_processing_failed" },
      { status: 500 }
    );
  }
}
