import { tryDirectImageHub } from "@/lib/image-hub-direct";
import { submittedTaskId } from '@/lib/generation-submission-context';
import { withContentModeration } from "@/lib/content-moderation";
import { moderatedTaskId } from '@/lib/moderation-context';
import { applyGenerationWait } from "@/lib/regional-delay";
import { NextRequest, NextResponse } from "next/server";

import {
  findImageGenerationByUuid,
  ImageGenerationStatus,
  insertImageGeneration,
} from "@/models/image-generation";
import { findImageGenerationBatchByUuid } from "@/models/image-generation-batch";
import {
  CreditsAmount,
  CreditsTransType,
  getUserCredits,
  increaseCredits,
  reserveGenerationCredits,
} from "@/services/credit";
import { getUserUuid } from "@/services/user";
import { ensurePublicUrls } from "@/lib/image-generation-common";
import {
  startInitialGrsaiAttempt,
} from "@/lib/grsai-kie-image-fallback";
import { getOneYearLaterTimestr } from "@/lib/time";
import { getUuid } from "@/lib/hash";
import {
  GRSAI_PRIMARY_IMAGE_MODEL,
  KIE_NANO_BANANA_EDIT_MODEL,
  KIE_NANO_BANANA_MODEL,
} from "@/lib/image-provider-adapters";
import {
  ImageGenerationRequestParams,
  ImageProviderAttemptEvent,
} from "@/types/image-generation";

export const runtime = "nodejs";

const DAILY_LIMIT = 10;
const requestCounts = new Map<string, { count: number; date: string }>();

function checkRateLimit(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-for");
  const key = forwarded ? forwarded.split(",")[0] : "unknown";
  const today = new Date().toISOString().split("T")[0];
  const current = requestCounts.get(key);
  if (!current || current.date !== today) {
    requestCounts.set(key, { count: 1, date: today });
    return true;
  }
  if (current.count >= DAILY_LIMIT) return false;
  current.count += 1;
  return true;
}

async function generateWithoutModeration(req: NextRequest) {
  const requestId = crypto.randomUUID();
  let generationId: string | undefined;
  let chargedUserUuid: string | undefined;
  let creditReservationId: string | undefined;
  let recordInserted = false;

  try {
    const userUuid = await getUserUuid();
    if (!userUuid) {
      return NextResponse.json(
        { success: false, error: "authentication_required" },
        { status: 401 }
      );
    }

    const {
      prompt: rawPrompt,
      imageUrl,
      imageUrls,
      elements,
      mode,
      model,
      aspect_ratio,
      batch_id,
      batch_index,
      client_request_id,
      user_uuid: requestUserUuid,
    } = await req.json();

    if (requestUserUuid && requestUserUuid !== userUuid) {
      return NextResponse.json(
        { success: false, error: "user_uuid_mismatch" },
        { status: 403 }
      );
    }
    if (!checkRateLimit(req)) {
      return NextResponse.json(
        { success: false, error: "daily_limit_exceeded" },
        { status: 429 }
      );
    }

    const prompt = typeof rawPrompt === "string" ? rawPrompt.trim() : "";
    if (!prompt) {
      return NextResponse.json(
        { success: false, error: "prompt_required" },
        { status: 400 }
      );
    }

    const images = Array.isArray(imageUrls)
      ? imageUrls.filter(
          (url: unknown): url is string =>
            typeof url === "string" && url.length > 0
        )
      : typeof imageUrl === "string" && imageUrl.length > 0
        ? [imageUrl]
        : [];
    if (images.length > 8) {
      return NextResponse.json(
        { success: false, error: "too_many_images" },
        { status: 400 }
      );
    }
    const normalizedMode: "t2i" | "edit" =
      mode === "edit" || images.length > 0 ? "edit" : "t2i";
    const requestedImageModel =
      model === "gpt-image-2" ? "gpt-image-2" : "nano-banana";
    if (normalizedMode === "edit" && images.length === 0) {
      return NextResponse.json(
        { success: false, error: "edit_image_required" },
        { status: 400 }
      );
    }

    const credits = await getUserCredits(userUuid);
    await applyGenerationWait(req.headers, credits, CreditsAmount.GenerateCost);
    if (credits.left_credits < CreditsAmount.GenerateCost) {
      return NextResponse.json(
        { success: false, error: "insufficient_credits" },
        { status: 402 }
      );
    }

    const isBatchChild =
      typeof batch_id === "string" && batch_id.length > 0;
    if (isBatchChild) {
      const batch = await findImageGenerationBatchByUuid(batch_id);
      if (!batch || batch.user_uuid !== userUuid) {
        return NextResponse.json(
          { success: false, error: "invalid_batch" },
          { status: 400 }
        );
      }
      if (
        !Number.isInteger(batch_index) ||
        batch_index < 1 ||
        batch_index > batch.output_count
      ) {
        return NextResponse.json(
          { success: false, error: "invalid_batch_index" },
          { status: 400 }
        );
      }
    }

    const publicImageUrls = images.length
      ? await ensurePublicUrls(images, userUuid, "grsai-inputs")
      : [];
    if (normalizedMode === "edit" && publicImageUrls.length === 0) {
      return NextResponse.json(
        { success: false, error: "upload_failed" },
        { status: 400 }
      );
    }

    const grsaiModel = GRSAI_PRIMARY_IMAGE_MODEL;
    const kieFallbackModel =
      normalizedMode === "edit"
        ? KIE_NANO_BANANA_EDIT_MODEL
        : KIE_NANO_BANANA_MODEL;
    const requestParams: ImageGenerationRequestParams = {
      prompt,
      mode: normalizedMode,
      aspectRatio: aspect_ratio || "auto",
      imageSize: process.env.GRSAI_IMAGE_SIZE?.trim() || "1K",
      publicImageUrls,
      requestedModel: requestedImageModel,
      grsaiModel,
      kieFallbackModel,
    };

    const hubRecord = await tryDirectImageHub({userUuid,
      clientRequestId: client_request_id || req.headers.get("x-generation-request-id"), provider: "grsai", params: requestParams,
      elements: elements || prompt, batchId: isBatchChild ? batch_id : undefined, batchIndex: isBatchChild ? batch_index : undefined});
    if (hubRecord) return NextResponse.json({success: true, generation_id: hubRecord.uuid,
      task_id: hubRecord.active_external_task_id || null, status: hubRecord.status});

    generationId = submittedTaskId() || moderatedTaskId() || getUuid();
    creditReservationId = getUuid();
    const reserved = await reserveGenerationCredits({
      user_uuid: userUuid,
      credits: CreditsAmount.GenerateCost,
      trans_no: creditReservationId,
    });
    if (!reserved) {
      return NextResponse.json(
        { success: false, error: "insufficient_credits" },
        { status: 402 }
      );
    }
    chargedUserUuid = userUuid;

    const now = new Date().toISOString();
    const startingEvent: ImageProviderAttemptEvent = {
      attemptNo: 1,
      role: "primary",
      provider: "grsai",
      model: grsaiModel,
      event: "image_attempt_starting",
      status: "starting",
      trigger: "user_request",
      source: "submission",
      occurredAt: now,
    };
    await insertImageGeneration({
      uuid: generationId,
      user_uuid: userUuid,
      original_image_url: publicImageUrls.length
        ? JSON.stringify(publicImageUrls)
        : undefined,
      generated_image_url: "",
      theme: "AI Generated",
      elements: elements || prompt,
      status: ImageGenerationStatus.Processing,
      credits_used: CreditsAmount.GenerateCost,
      created_at: now,
      updated_at: now,
      provider: "grsai",
      model: grsaiModel,
      actual_provider: "grsai",
      actual_model: grsaiModel,
      active_attempt_no: 1,
      active_attempt_started_at: now,
      grsai_retry_count: 0,
      fallback_status: "none",
      refund_status: "none",
      provider_attempts: [startingEvent],
      request_params: requestParams,
      batch_id: isBatchChild ? batch_id : undefined,
      batch_index: isBatchChild ? batch_index : undefined,
      credit_trans_no: creditReservationId,
    });
    recordInserted = true;

    const parent = await findImageGenerationByUuid(generationId);
    if (!parent) throw new Error("generation_record_unavailable");
    const progressed = await startInitialGrsaiAttempt(parent);
    const finalRecord =
      progressed || (await findImageGenerationByUuid(generationId)) || parent;

    console.info("[ImageProviderFallback]", {
      event: "submission_progressed",
      requestId,
      generationId,
      status: finalRecord.status,
      provider: finalRecord.provider,
      actualProvider: finalRecord.actual_provider,
      attemptNo: finalRecord.active_attempt_no,
      fallbackStatus: finalRecord.fallback_status,
    });

    return NextResponse.json({
      success: true,
      generation_id: generationId,
      task_id:
        finalRecord.active_external_task_id ||
        finalRecord.grsai_task_id ||
        finalRecord.kie_task_id,
      status: finalRecord.status,
      provider: finalRecord.provider,
      actual_provider: finalRecord.actual_provider,
      retry_count: finalRecord.grsai_retry_count || 0,
      fallback_status: finalRecord.fallback_status || "none",
    });
  } catch (error) {
    console.error("[ImageProviderFallback]", {
      event: "submission_failed",
      requestId,
      generationId,
      error: error instanceof Error ? error.message : String(error),
    });

    if (chargedUserUuid && generationId && recordInserted) {
      const record = await findImageGenerationByUuid(generationId).catch(
        () => undefined
      );
      // The provider create outcome may be unknown when the local request
      // throws. Keep the charged parent processing; the frontend GET will
      // recover it into KIE fallback after the bounded starting lease.
      return NextResponse.json({
        success: true,
        generation_id: generationId,
        status: record?.status || "processing",
        actual_provider: record?.actual_provider || "grsai",
      });
    }

    if (chargedUserUuid && generationId) {
      await increaseCredits({
        user_uuid: chargedUserUuid,
        trans_type: CreditsTransType.Refund,
        credits: CreditsAmount.GenerateCost,
        expired_at: getOneYearLaterTimestr(),
        trans_no: `image-refund:${generationId}`,
      }).catch(() => undefined);
    }

    return NextResponse.json(
      { success: false, error: "generation_failed" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return withContentModeration(req, "image", "legacy:generate-grsai", generateWithoutModeration, {regionalOnly:true});
}
