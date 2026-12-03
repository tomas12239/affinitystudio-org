import { NextRequest, NextResponse } from "next/server";

import { verifyReplicateWebhook } from "@/lib/upscayl-provider";
import {
  isExpectedReplicateImageModel,
  parseReplicateImagePrediction,
  type ReplicateImagePrediction,
} from "@/lib/image-providers/replicate-image";
import {
  handleRoutedImageWebhook,
  isRoutedImageGeneration,
} from "@/lib/routed-image-generation";
import {
  findImageGenerationByUuid,
  ImageGenerationStatus,
} from "@/models/image-generation";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const generationId = req.nextUrl.searchParams.get("generation_id") || "";
  const attemptNo = Number.parseInt(
    req.nextUrl.searchParams.get("attempt_no") || "",
    10,
  );
  try {
    const rawBody = await req.text();
    const verified = await verifyReplicateWebhook({
      rawBody,
      webhookId: req.headers.get("webhook-id"),
      webhookTimestamp: req.headers.get("webhook-timestamp"),
      webhookSignature: req.headers.get("webhook-signature"),
    });
    if (!verified) {
      return NextResponse.json(
        { success: false, error: "invalid_webhook_signature" },
        { status: 401 },
      );
    }
    if (!generationId || !Number.isSafeInteger(attemptNo) || attemptNo < 1) {
      return NextResponse.json(
        { success: false, error: "invalid_webhook_target" },
        { status: 400 },
      );
    }

    const prediction = JSON.parse(rawBody) as ReplicateImagePrediction;
    const externalTaskId =
      typeof prediction.id === "string" ? prediction.id : "";
    if (!externalTaskId || !isExpectedReplicateImageModel(prediction.model)) {
      return NextResponse.json(
        { success: false, error: "invalid_prediction_payload" },
        { status: 400 },
      );
    }
    const record = await findImageGenerationByUuid(generationId);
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
      record.actual_provider !== "replicate" ||
      (record.active_attempt_no || 1) !== attemptNo ||
      (record.active_external_task_id &&
        record.active_external_task_id !== externalTaskId)
    ) {
      return NextResponse.json({ success: true, ignored: "stale_attempt" });
    }
    await handleRoutedImageWebhook({
      record,
      provider: "replicate",
      attemptNo,
      externalTaskId,
      status: parseReplicateImagePrediction(prediction),
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[ReplicateImageWebhook]", {
      event: "webhook_failed",
      generationId,
      attemptNo,
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { success: false, error: "webhook_processing_failed" },
      { status: 500 },
    );
  }
}
