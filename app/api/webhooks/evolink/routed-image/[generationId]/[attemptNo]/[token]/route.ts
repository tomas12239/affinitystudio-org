import { NextRequest, NextResponse } from "next/server";

import { verifyRoutedImageCallbackToken } from "@/lib/image-fallback-callback-signing";
import {
  isExpectedEvolinkImageModel,
  parseEvolinkImageTask,
  type EvolinkImageTask,
} from "@/lib/image-providers/evolink-image";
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
      "evolink",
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
    const body = (await req.json()) as EvolinkImageTask;
    const externalTaskId = typeof body.id === "string" ? body.id : "";
    if (!externalTaskId || !isExpectedEvolinkImageModel(body.model)) {
      return NextResponse.json(
        { success: false, error: "invalid_task_payload" },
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
      record.actual_provider !== "evolink" ||
      (record.active_attempt_no || 1) !== attemptNo ||
      (record.active_external_task_id &&
        record.active_external_task_id !== externalTaskId)
    ) {
      return NextResponse.json({ success: true, ignored: "stale_attempt" });
    }
    await handleRoutedImageWebhook({
      record,
      provider: "evolink",
      attemptNo,
      externalTaskId,
      status: parseEvolinkImageTask(body),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[EvolinkImageWebhook]", {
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
