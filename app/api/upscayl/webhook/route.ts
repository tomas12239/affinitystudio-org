import { NextRequest, NextResponse } from "next/server";
import {
  finalizeUpscaylGeneration,
  retryUpscaylPrediction,
  type ReplicatePrediction,
  UPSCAYL_MODEL,
  UPSCAYL_PROVIDER,
  verifyReplicateWebhook,
} from "@/lib/upscayl-provider";
import {
  attachReplicatePredictionIfActive,
  findImageGenerationByUuid,
  ImageGenerationStatus,
} from "@/models/image-generation";
import {
  failImageGenerationAndRefundOnce,
  reconcileImageGenerationRefund,
} from "@/lib/image-generation-finalizer";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const generationId = req.nextUrl.searchParams.get("generation_id") || "";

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

    if (!generationId) {
      return NextResponse.json(
        { success: false, error: "missing_generation_id" },
        { status: 400 },
      );
    }

    const prediction = JSON.parse(rawBody) as ReplicatePrediction & {
      model?: string;
    };
    if (!prediction.id || !prediction.status) {
      return NextResponse.json(
        { success: false, error: "invalid_prediction_payload" },
        { status: 400 },
      );
    }
    if (prediction.model && prediction.model !== UPSCAYL_MODEL) {
      return NextResponse.json(
        { success: false, error: "prediction_model_mismatch" },
        { status: 409 },
      );
    }

    let record = await findImageGenerationByUuid(generationId);
    if (record?.request_params?.hubModel) return NextResponse.json({ success: true });
    if (
      !record ||
      record.actual_provider !== UPSCAYL_PROVIDER ||
      record.model !== UPSCAYL_MODEL
    ) {
      return NextResponse.json(
        { success: false, error: "generation_not_found" },
        { status: 404 },
      );
    }

    const previousPredictionId =
      typeof record.provider_error_details?.previousPredictionId === "string"
        ? record.provider_error_details.previousPredictionId
        : undefined;
    if (previousPredictionId === prediction.id) {
      return NextResponse.json({ success: true, duplicate: true, stale: true });
    }
    if (
      record.replicate_prediction_id &&
      record.replicate_prediction_id !== prediction.id
    ) {
      return NextResponse.json(
        { success: false, error: "prediction_id_mismatch" },
        { status: 409 },
      );
    }
    if (!record.replicate_prediction_id) {
      const attached = await attachReplicatePredictionIfActive(
        record.uuid,
        prediction.id,
      );
      if (!attached) {
        return NextResponse.json(
          { success: false, error: "prediction_attach_conflict" },
          { status: 409 },
        );
      }
      record = attached;
    }

    if (record.status === ImageGenerationStatus.Completed) {
      return NextResponse.json({ success: true, duplicate: true });
    }
    if (record.status === ImageGenerationStatus.Failed) {
      await reconcileImageGenerationRefund(record);
      return NextResponse.json({ success: true, duplicate: true });
    }

    if (prediction.status === "succeeded" && prediction.output) {
      await finalizeUpscaylGeneration({
        generation: record,
        prediction,
        source: "webhook",
      });
    } else if (
      prediction.status === "failed" ||
      prediction.status === "canceled"
    ) {
      if (prediction.status === "failed") {
        const retried = await retryUpscaylPrediction({
          generation: record,
          prediction,
          webhookBaseUrl:
            process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin,
          source: "webhook",
        });
        if (retried.handled) {
          return NextResponse.json({ success: true, retried: true });
        }
      }
      await failImageGenerationAndRefundOnce({
        record,
        errorCode:
          prediction.status === "canceled"
            ? "provider_canceled"
            : "provider_failed",
        providerCode: prediction.status,
        providerMessage:
          typeof prediction.error === "string"
            ? prediction.error
            : `Upscale task ${prediction.status}`,
        stage: "replicate_webhook",
        provider: "replicate",
        attemptNo: record.active_attempt_no || 1,
        externalTaskId: prediction.id,
        event: {
          attemptNo: record.active_attempt_no || 1,
          role: (record.active_attempt_no || 1) > 1 ? "retry" : "primary",
          provider: "replicate",
          model: record.actual_model || UPSCAYL_MODEL,
          externalTaskId: prediction.id,
          event: "upscayl_failed",
          status: "failed",
          outcome: "rejected",
          trigger: "provider_webhook",
          source: "webhook",
          errorCode: prediction.status,
          errorMessage:
            typeof prediction.error === "string"
              ? prediction.error
              : undefined,
          occurredAt: new Date().toISOString(),
        },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[Upscayl] webhook failed", {
      generationId: generationId || undefined,
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { success: false, error: "webhook_processing_failed" },
      { status: 500 },
    );
  }
}
