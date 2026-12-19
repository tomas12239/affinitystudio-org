import { withContentModeration } from '@/lib/content-moderation';
import { moderatedTaskId } from '@/lib/moderation-context';
import { applyGenerationWait } from "@/lib/regional-delay";
import { NextRequest, NextResponse } from "next/server";

import { prepareGenerationInputUrls } from "@/lib/image-generation-assets";
import {
  generationCountryFromHeaders,
  imageSafetyErrorForClient,
  moderateGenerationPrompt,
  videoBrowserSignalsFromHeaders,
} from "@/lib/generation-content-safety";
import {
  selectImageRoute,
  shouldUseComplexFreeTextModel,
} from "@/lib/image-generation-routing";
import { isLocalFreeRoutingTestUser } from "@/lib/image-generation-test-routing";
import {
  createImageGenerationParent,
  generationIdFromClientRequest,
} from "@/lib/image-generation-submission";
import { startRoutedImageGeneration } from "@/lib/routed-image-generation";
import {
  GRSAI_PRIMARY_IMAGE_MODEL,
  KIE_NANO_BANANA_EDIT_MODEL,
} from "@/lib/image-provider-adapters";
import { findImageGenerationBatchByUuid } from "@/models/image-generation-batch";
import { CreditsAmount, getUserCredits } from "@/services/credit";
import { getUserUuid } from "@/services/user";
import type { ImageGenerationRequestParams } from "@/types/image-generation";

export const runtime = "nodejs";

const MAX_IMAGES = 8;
const MAX_PROMPT_LENGTH = 1000;
const DAILY_LIMIT = 10;
const requestCounts = new Map<string, { count: number; date: string }>();

function checkRateLimit(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-for");
  const key = forwarded ? forwarded.split(",")[0].trim() : "unknown";
  const date = new Date().toISOString().split("T")[0];
  const current = requestCounts.get(key);
  if (!current || current.date !== date) {
    requestCounts.set(key, { count: 1, date });
    return true;
  }
  if (current.count >= DAILY_LIMIT) return false;
  current.count += 1;
  return true;
}

function errorResponse(error: unknown) {
  const code = error instanceof Error ? error.message : String(error || "");
  if (code === "insufficient_credits") {
    return NextResponse.json({ success: false, error: code }, { status: 402 });
  }
  if (
    /invalid_image|image_(size|format|resolution|url)|upload_failed|too_many_images|edit_image_required/.test(
      code,
    )
  ) {
    return NextResponse.json(
      { success: false, error: code },
      { status: 400 },
    );
  }
  return NextResponse.json(
    { success: false, error: "generation_failed" },
    { status: 500 },
  );
}

function normalizedErrorCode(error: unknown) {
  const value = error instanceof Error ? error.message : String(error || "");
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100);
  return normalized || "generation_failed";
}

async function generateWithoutModeration(req: NextRequest) {
  const requestId = crypto.randomUUID();
  let userUuid = "";
  let generationId = "";
  try {
    userUuid = (await getUserUuid()) || "";
    if (!userUuid) {
      return NextResponse.json(
        { success: false, error: "authentication_required" },
        { status: 401 },
      );
    }
    if (!checkRateLimit(req)) {
      return NextResponse.json(
        { success: false, error: "daily_limit_exceeded" },
        { status: 429 },
      );
    }

    const body = await req.json();
    if (body.user_uuid && body.user_uuid !== userUuid) {
      return NextResponse.json(
        { success: false, error: "user_uuid_mismatch" },
        { status: 403 },
      );
    }
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) {
      return NextResponse.json(
        { success: false, error: "prompt_required" },
        { status: 400 },
      );
    }
    if (prompt.length > MAX_PROMPT_LENGTH) {
      return NextResponse.json(
        { success: false, error: "prompt_too_long_for_image_model" },
        { status: 400 },
      );
    }
    const moderation = moderateGenerationPrompt(prompt, "image", generationCountryFromHeaders(req.headers),
      videoBrowserSignalsFromHeaders(req.headers));
    if (!moderation.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: imageSafetyErrorForClient(moderation.error),
          moderation_error: moderation.error,
        },
        { status: 400 },
      );
    }

    const rawImages = Array.isArray(body.imageUrls)
      ? body.imageUrls.filter((value: unknown): value is string => typeof value === "string" && value.length > 0)
      : typeof body.imageUrl === "string" && body.imageUrl
        ? [body.imageUrl]
        : [];
    if (rawImages.length > MAX_IMAGES) {
      return NextResponse.json(
        { success: false, error: "too_many_images" },
        { status: 400 },
      );
    }
    const mode: "t2i" | "edit" = body.mode === "edit" || rawImages.length ? "edit" : "t2i";
    if (mode === "edit" && !rawImages.length) {
      return NextResponse.json(
        { success: false, error: "edit_image_required" },
        { status: 400 },
      );
    }

    const credits = await getUserCredits(userUuid);
    if (credits.left_credits < CreditsAmount.GenerateCost) {
      console.info("[ImageRouter]", {
        event: "submission_blocked",
        requestId,
        userUuid,
        status: 402,
        errorCode: "insufficient_credits",
      });
      return NextResponse.json(
        { success: false, error: "insufficient_credits" },
        { status: 402 },
      );
    }
    await applyGenerationWait(req.headers, credits, CreditsAmount.GenerateCost);

    const isBatchChild = typeof body.batch_id === "string" && body.batch_id.length > 0;
    if (isBatchChild) {
      const batch = await findImageGenerationBatchByUuid(body.batch_id);
      if (!batch || batch.user_uuid !== userUuid) {
        return NextResponse.json(
          { success: false, error: "invalid_batch" },
          { status: 400 },
        );
      }
      if (
        !Number.isInteger(body.batch_index) ||
        body.batch_index < 1 ||
        body.batch_index > batch.output_count
      ) {
        return NextResponse.json(
          { success: false, error: "invalid_batch_index" },
          { status: 400 },
        );
      }
    }

    const publicImageUrls = rawImages.length
      ? await prepareGenerationInputUrls({
          urls: rawImages,
          userUuid,
          prefix: "generation-inputs",
        })
      : [];
    if (rawImages.length) {
      console.info("[ImageRouter]", {
        event: "input_images_prepared",
        requestId,
        userUuid,
        imageCount: publicImageUrls.length,
      });
    }
    const requestedModel = typeof body.model === "string" ? body.model : "nano-banana-2";
    const billingPaidUser = credits.is_recharged === true;
    const freeTestOverride = isLocalFreeRoutingTestUser(userUuid);
    const paidUser = billingPaidUser && !freeTestOverride;
    const route = selectImageRoute({
      paidUser,
      mode,
      prompt,
    });
    const complexPrompt =
      !paidUser &&
      mode === "t2i" &&
      shouldUseComplexFreeTextModel({ prompt });
    generationId = generationIdFromClientRequest(body.client_request_id);
    console.info("[ImageRouter]", {
      event: "route_selected",
      requestId,
      userUuid,
      generationId,
      route: route.key,
      mode,
      paidUser,
      billingPaidUser,
      freeTestOverride,
      complexPrompt,
      primaryProvider: route.primary.provider,
      primaryModel: route.primary.model,
      fallbackProvider: route.fallback?.provider || null,
      fallbackModel: route.fallback?.model || null,
      finalFallbackProvider: route.finalFallback?.provider || null,
      finalFallbackModel: route.finalFallback?.model || null,
      ultimateFallbackProvider: route.ultimateFallback?.provider || null,
      ultimateFallbackModel: route.ultimateFallback?.model || null,
    });
    const params: ImageGenerationRequestParams = {
      runtime: "image-router-v1",
      routeKey: route.key,
      prompt,
      mode,
      aspectRatio: typeof body.aspect_ratio === "string" ? body.aspect_ratio : "1:1",
      imageSize: process.env.GRSAI_IMAGE_SIZE?.trim() || "1K",
      publicImageUrls,
      requestedModel,
      grsaiModel: GRSAI_PRIMARY_IMAGE_MODEL,
      kieFallbackModel: KIE_NANO_BANANA_EDIT_MODEL,
      primaryProvider: route.primary.provider,
      primaryModel: route.primary.model,
      fallbackProvider: route.fallback?.provider,
      fallbackModel: route.fallback?.model,
      finalFallbackProvider: route.finalFallback?.provider,
      finalFallbackModel: route.finalFallback?.model,
      ultimateFallbackProvider: route.ultimateFallback?.provider,
      ultimateFallbackModel: route.ultimateFallback?.model,
      complexPrompt,
      paidUser,
    };

    const parent = await createImageGenerationParent({
      generationId,
      userUuid,
      route,
      params,
      elements: typeof body.elements === "string" ? body.elements : prompt,
      batchId: isBatchChild ? body.batch_id : undefined,
      batchIndex: isBatchChild ? body.batch_index : undefined,
    });
    const progressed = parent.created
      ? await startRoutedImageGeneration(parent.record)
      : parent.record;

    console.info("[ImageRouter]", {
      event: "submission_progressed",
      requestId,
      userUuid,
      generationId,
      route: route.key,
      status: progressed.status,
      provider: progressed.actual_provider,
      attemptNo: progressed.active_attempt_no,
    });
    return NextResponse.json({
      success: true,
      generation_id: generationId,
      status: progressed.status,
    });
  } catch (error) {
    console.error("[ImageRouter]", {
      event: "submission_failed",
      requestId,
      userUuid: userUuid || undefined,
      generationId: generationId || undefined,
      errorCode: normalizedErrorCode(error),
    });
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  return withContentModeration(req, 'image', 'routed', generateWithoutModeration);
}
