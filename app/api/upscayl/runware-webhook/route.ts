import { NextRequest, NextResponse } from "next/server";
import { attachRunwareUpscaylTaskIfActive, findImageGenerationByUuid, ImageGenerationStatus } from "@/models/image-generation";
import { finalizeUpscaylGeneration, UPSCAYL_MODEL } from "@/lib/upscayl-provider";
import { parseRunwareResponse, verifyRunwareUpscaleWebhookSignature } from "@/lib/runware-upscayl";
import { startRunwareUpscaylFallback } from "@/lib/runware-upscayl-fallback";
import { reconcileImageGenerationRefund } from "@/lib/image-generation-finalizer";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const generationId = req.nextUrl.searchParams.get("generation_id") || "";
  const signature = req.nextUrl.searchParams.get("signature") || "";
  try {
    if (!await verifyRunwareUpscaleWebhookSignature(generationId, signature)) {
      return NextResponse.json({ success: false, error: "invalid_webhook_signature" }, { status: 401 });
    }
    const record = await findImageGenerationByUuid(generationId);
    if (record?.request_params?.hubModel) return NextResponse.json({ success: true });
    if (!record || record.actual_provider !== "runware" || record.model !== UPSCAYL_MODEL) {
      return NextResponse.json({ success: true, stale: true });
    }
    const body = await req.json();
    const tasks = [
      ...(Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : body?.taskUUID ? [body] : []),
      ...(Array.isArray(body?.errors) ? body.errors : []),
    ];
    const taskId = record.active_external_task_id || tasks.find((item) => typeof item?.taskUUID === "string")?.taskUUID;
    if (!taskId) return NextResponse.json({ success: false, error: "missing_task_id" }, { status: 400 });
    const prediction = parseRunwareResponse(body, taskId);
    if (record.active_external_task_id && record.active_external_task_id !== prediction.id) {
      return NextResponse.json({ success: false, error: "task_id_mismatch" }, { status: 409 });
    }
    const attached = record.active_external_task_id ? record : await attachRunwareUpscaylTaskIfActive(record.uuid, prediction.id);
    if (!attached) return NextResponse.json({ success: true, duplicate: true });
    if (attached.status === ImageGenerationStatus.Completed) return NextResponse.json({ success: true, duplicate: true });
    if (attached.status === ImageGenerationStatus.Failed) {
      await reconcileImageGenerationRefund(attached);
      return NextResponse.json({ success: true, duplicate: true });
    }
    if (prediction.status === "succeeded" && prediction.output) {
      await finalizeUpscaylGeneration({ generation: attached, prediction, source: "webhook" });
    } else if (prediction.status === "failed" || prediction.status === "canceled") {
      await startRunwareUpscaylFallback({ generation: attached, failedTaskId: prediction.id, reason: prediction.error || prediction.status, webhookBaseUrl: process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin, source: "webhook" });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[Upscayl] Runware webhook failed", { generationId, error: error instanceof Error ? error.message : String(error) });
    return NextResponse.json({ success: false, error: "webhook_processing_failed" }, { status: 500 });
  }
}
