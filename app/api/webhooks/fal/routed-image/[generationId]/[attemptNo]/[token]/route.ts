import { NextRequest, NextResponse } from "next/server";

import { verifyRoutedImageCallbackToken } from "@/lib/image-fallback-callback-signing";
import {
  parseFalImageWebhook,
  type FalImageWebhookPayload,
} from "@/lib/image-providers/fal-z-image";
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
      "fal",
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
    const body = (await req.json()) as FalImageWebhookPayload;
    const externalTaskId =
      typeof body.request_id === "string"
        ? body.request_id
        : typeof body.gateway_request_id === "string"
          ? body.gateway_request_id
          : "";
    if (!externalTaskId) {
      return NextResponse.json(
        { success: false, error: "missing_request_id" },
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
      record.actual_provider !== "fal" ||
      (record.active_attempt_no || 1) !== attemptNo ||
      (record.active_external_task_id &&
        record.active_external_task_id !== externalTaskId)
    ) {
      return NextResponse.json({ success: true, ignored: "stale_attempt" });
    }
    await handleRoutedImageWebhook({
      record,
      provider: "fal",
      attemptNo,
      externalTaskId,
      status: parseFalImageWebhook(body),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[FalImageWebhook]", {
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
