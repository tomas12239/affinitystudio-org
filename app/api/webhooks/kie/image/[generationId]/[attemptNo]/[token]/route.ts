import { NextRequest, NextResponse } from "next/server";

import {
  appendImageProviderAttemptEvent,
  findImageGenerationByUuid,
  ImageGenerationStatus,
} from "@/models/image-generation";
import { getSupabaseClient, getTableName } from "@/models/db";
import { verifyImageFallbackCallbackToken } from "@/lib/image-fallback-callback-signing";
import { parseKieImageProviderPayload } from "@/lib/image-provider-adapters";
import {
  handleKieFailure,
  requestParamsFromRecord,
} from "@/lib/grsai-kie-image-fallback";
import { completeImageGenerationFromProvider } from "@/lib/image-generation-finalizer";
import { ImageGeneration } from "@/types/image-generation";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: {
    params: Promise<{
      generationId: string;
      attemptNo: string;
      token: string;
    }>;
  }
) {
  const { generationId, attemptNo: rawAttemptNo, token } = await context.params;
  const attemptNo = Number.parseInt(rawAttemptNo, 10);
  if (
    !Number.isSafeInteger(attemptNo) ||
    !verifyImageFallbackCallbackToken(generationId, attemptNo, token)
  ) {
    return NextResponse.json(
      { success: false, error: "invalid_signature" },
      { status: 401 }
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
        { status: 400 }
      );
    }

    let record = await findImageGenerationByUuid(generationId);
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
      record.actual_provider !== "kie" ||
      (record.active_attempt_no || 1) !== attemptNo
    ) {
      return NextResponse.json({ success: true, ignored: "stale_attempt" });
    }
    if (
      record.active_external_task_id &&
      record.active_external_task_id !== externalTaskId
    ) {
      return NextResponse.json({ success: true, ignored: "stale_task" });
    }

    if (
      !record.active_external_task_id &&
      record.fallback_status === "starting"
    ) {
      const { data, error } = await getSupabaseClient()
        .from(getTableName("image_generations"))
        .update({
          kie_task_id: externalTaskId,
          active_external_task_id: externalTaskId,
          fallback_status: "processing",
          provider_last_state: String(providerData?.state || "processing"),
          updated_at: new Date().toISOString(),
        })
        .eq("uuid", generationId)
        .eq("status", ImageGenerationStatus.Processing)
        .eq("actual_provider", "kie")
        .eq("active_attempt_no", attemptNo)
        .is("active_external_task_id", null)
        .select("*");
      if (error) throw error;
      const recovered = data?.[0] as ImageGeneration | undefined;
      if (!recovered) {
        record = (await findImageGenerationByUuid(generationId)) || record;
        if (record.active_external_task_id !== externalTaskId) {
          return NextResponse.json({
            success: true,
            ignored: "activation_lost",
          });
        }
      } else {
        record = recovered;
        await appendImageProviderAttemptEvent(record.uuid, {
          attemptNo,
          role: "fallback",
          provider: "kie",
          model: record.actual_model || requestParamsFromRecord(record).kieFallbackModel,
          externalTaskId,
          event: "image_fallback_callback_recovered",
          status: "processing",
          outcome: "accepted",
          trigger: "provider_webhook",
          source: "webhook",
          occurredAt: new Date().toISOString(),
        }).catch(() => undefined);
      }
    }

    const status = parseKieImageProviderPayload(
      providerData,
      body?.msg || body?.message
    );
    if (status.status === "processing") {
      await getSupabaseClient()
        .from(getTableName("image_generations"))
        .update({
          provider_last_state: status.rawState,
          provider_next_poll_at: new Date(Date.now() + 3000).toISOString(),
          provider_poll_failures: 0,
          updated_at: new Date().toISOString(),
        })
        .eq("uuid", record.uuid)
        .eq("status", ImageGenerationStatus.Processing)
        .eq("active_attempt_no", attemptNo)
        .eq("active_external_task_id", externalTaskId);
      return NextResponse.json({ success: true });
    }

    if (status.status === "succeeded") {
      await completeImageGenerationFromProvider({
        record,
        provider: "kie",
        model:
          record.actual_model ||
          requestParamsFromRecord(record).kieFallbackModel,
        attemptNo,
        externalTaskId,
        originalUrl: status.resultUrl,
        costTime: status.costTime,
        source: "webhook",
      });
      return NextResponse.json({ success: true });
    }

    await handleKieFailure({
      record,
      externalTaskId,
      status,
      source: "webhook",
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[ImageFallbackWebhook]", {
      event: "webhook_failed",
      generationId,
      attemptNo,
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { success: false, error: "webhook_processing_failed" },
      { status: 500 }
    );
  }
}
