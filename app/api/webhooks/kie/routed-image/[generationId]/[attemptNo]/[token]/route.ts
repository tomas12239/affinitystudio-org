import { NextRequest, NextResponse } from "next/server";

import { verifyRoutedImageCallbackToken } from "@/lib/image-fallback-callback-signing";
import { parseKieImageProviderPayload } from "@/lib/image-provider-adapters";
import {
  handleRoutedImageWebhook,
  isRoutedImageGeneration,
} from "@/lib/routed-image-generation";
import {
  findImageGenerationByUuid,
  ImageGenerationStatus,
} from "@/models/image-generation";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: {
    params: Promise<{ generationId: string; attemptNo: string; token: string }>;
  },
) {
  const params = await context.params;
  const attemptNo = Number.parseInt(params.attemptNo, 10);
  if (
    !Number.isSafeInteger(attemptNo) ||
    !verifyRoutedImageCallbackToken(
      "kie",
      params.generationId,
      attemptNo,
      params.token,
    )
  ) {
    return NextResponse.json(
      { success: false, error: "invalid_signature" },
      { status: 401 },
    );
  }

  try {
    const body = await req.json();
    const providerData = body?.data || {};
    const externalTaskId = providerData?.taskId
      ? String(providerData.taskId)
      : "";
    if (!externalTaskId) {
      return NextResponse.json(
        { success: false, error: "missing_task_id" },
        { status: 400 },
      );
    }
    const record = await findImageGenerationByUuid(params.generationId);
    if (!record || !isRoutedImageGeneration(record)) {
      return NextResponse.json({ success: true, ignored: "record_not_found" });
    }
    if (
      record.status === ImageGenerationStatus.Completed ||
      record.status === ImageGenerationStatus.Failed
    ) {
      return NextResponse.json({ success: true, ignored: "terminal" });
    }
    if (
      record.actual_provider !== "kie" ||
      (record.active_attempt_no || 1) !== attemptNo ||
      (record.active_external_task_id &&
        record.active_external_task_id !== externalTaskId)
    ) {
      return NextResponse.json({ success: true, ignored: "stale_attempt" });
    }
    await handleRoutedImageWebhook({
      record,
      provider: "kie",
      attemptNo,
      externalTaskId,
      status: parseKieImageProviderPayload(
        providerData,
        body?.msg || body?.message,
      ),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[KieRoutedImageWebhook]", {
      event: "webhook_failed",
      generationId: params.generationId,
      attemptNo,
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { success: false, error: "webhook_processing_failed" },
      { status: 500 },
    );
  }
}
