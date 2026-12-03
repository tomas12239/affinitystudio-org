import { prepareImageHubParams } from "@/lib/image-hub-params";
import { syncImageHub, admitImageHub } from "@/lib/image-hub";
import { moderatedTaskId } from '@/lib/moderation-context';
import { NextRequest, NextResponse } from "next/server";
import { getUuid } from "@/lib/hash";
import {
  assertAllowedUpscaylSourceUrl,
  createUpscaylPrediction,
  isRetryableReplicateCreateError,
  ReplicateUpscaylError,
  UPSCAYL_MODEL,
  UPSCAYL_MODEL_VERSION,
  UPSCAYL_PROVIDER,
} from "@/lib/upscayl-provider";
import {
  inspectUpscaylSource,
  normalizeUpscaylScale,
} from "@/lib/upscayl-limits";
import {
  attachReplicatePredictionIfActive,
  appendImageProviderAttemptEvent,
  claimReplicateCreateRetry,
  countProcessingUpscaylGenerations,
  findImageGenerationByUuid,
  ImageGenerationStatus,
  insertImageGeneration,
  isUpscaylGenerationWithinConcurrencyLimit,
  updateImageGeneration,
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
import { getOneYearLaterTimestr } from "@/lib/time";
import {
  failImageGenerationAndRefundOnce,
  reconcileImageGenerationRefund,
} from "@/lib/image-generation-finalizer";
import type { ImageGeneration } from "@/types/image-generation";
import { REPLICATE_CREATE_MAX_ATTEMPTS } from "@/lib/replicate-create-safety";
import {
  createRunwareUpscaylPrediction,
  getRunwareUpscaleWebhookUrl,
  RunwareSubmissionRejectedError,
  RunwareSubmissionUnknownError,
  RUNWARE_UPSCALE_MODEL,
} from "@/lib/runware-upscayl";
import { startRunwareUpscaylFallback } from "@/lib/runware-upscayl-fallback";
import { attachRunwareUpscaylTaskIfActive } from "@/models/image-generation";

export const runtime = "nodejs";

const MAX_BATCH_INDEX = 10;
const DEFAULT_USER_CONCURRENCY_LIMIT = 2;

function userConcurrencyLimit() {
  const parsed = Number.parseInt(
    process.env.UPSCAYL_USER_CONCURRENCY_LIMIT || "",
    10,
  );
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 10
    ? parsed
    : DEFAULT_USER_CONCURRENCY_LIMIT;
}

async function generationIdFor(userUuid: string, clientRequestId: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${userUuid}:${clientRequestId}`),
  );
  return `upscayl-${Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("")}`;
}

function debitTransactionNo(generationId: string) {
  return `upscayl-debit:${generationId}`;
}

function refundTransactionNo(generationId: string) {
  return `image-refund:${generationId}`;
}

function errorLogDetails(error: unknown) {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    return {
      code: record.code,
      message: record.message,
      details: record.details,
      hint: record.hint,
    };
  }
  return { message: String(error) };
}

async function existingResponse(
  generation: ImageGeneration,
  userUuid: string,
) {
  if (
    generation.user_uuid !== userUuid ||
    !([UPSCAYL_PROVIDER, "runware"].includes(generation.actual_provider || "") || (generation.actual_provider === "gatehub" && generation.request_params?.hubModel === "phototea-upscayl")) ||
    generation.model !== UPSCAYL_MODEL
  ) {
    return NextResponse.json(
      { success: false, error: "generation_conflict" },
      { status: 409 },
    );
  }

  if (
    generation.status === ImageGenerationStatus.Completed &&
    generation.generated_image_url
  ) {
    return NextResponse.json({
      success: true,
      status: "completed",
      image: generation.generated_image_url,
      generation_id: generation.uuid,
      credits_reserved: true,
    });
  }

  if (generation.status === ImageGenerationStatus.Failed) {
    const refund = await reconcileImageGenerationRefund(generation);
    return NextResponse.json(
      {
        success: false,
        status: "failed",
        error: generation.error_message || "upscayl_failed",
        code: generation.provider_error_code || "provider_failed",
        confirmed_failure: true,
        refunded: refund.refunded,
        generation_id: generation.uuid,
        credits_reserved: true,
      },
      { status: 409 },
    );
  }

  return NextResponse.json(
    {
      success: true,
      status: "processing",
      generation_id: generation.uuid,
      prediction_id: generation.active_external_task_id || generation.replicate_prediction_id,
      credits_reserved: true,
    },
    { status: 202 },
  );
}

async function generateWithoutModeration(req: NextRequest) {
  const requestId = getUuid().slice(0, 8);
  const userUuid = await getUserUuid();
  if (!userUuid) {
    return NextResponse.json(
      { success: false, error: "authentication_required" },
      { status: 401 },
    );
  }

  let generationId = "";
  let debitTransNo = "";
  let creditReserved = false;
  let recordInserted = false;

  try {
    const body = await req.json();
    const imageUrl =
      typeof body.image_url === "string" ? body.image_url.trim() : "";
    const clientRequestId =
      typeof body.client_request_id === "string"
        ? body.client_request_id.trim()
        : "";
    const batchId =
      typeof body.batch_id === "string" ? body.batch_id.trim() : undefined;
    const batchIndex = body.batch_index;

    if (!imageUrl) {
      return NextResponse.json(
        { success: false, error: "image_required" },
        { status: 400 },
      );
    }
    if (!/^[a-zA-Z0-9-]{8,128}$/.test(clientRequestId)) {
      return NextResponse.json(
        { success: false, error: "invalid_client_request_id" },
        { status: 400 },
      );
    }
    if (batchId && (batchId.length > 128 || !/^[a-zA-Z0-9-]+$/.test(batchId))) {
      return NextResponse.json(
        { success: false, error: "invalid_batch_id" },
        { status: 400 },
      );
    }
    if (
      batchIndex !== undefined &&
      (!Number.isInteger(batchIndex) ||
        batchIndex < 1 ||
        batchIndex > MAX_BATCH_INDEX)
    ) {
      return NextResponse.json(
        { success: false, error: "invalid_batch_index" },
        { status: 400 },
      );
    }
    if (
      (batchId && batchIndex === undefined) ||
      (!batchId && batchIndex !== undefined)
    ) {
      return NextResponse.json(
        { success: false, error: "invalid_batch_context" },
        { status: 400 },
      );
    }
    if (batchId) {
      const batch = await findImageGenerationBatchByUuid(batchId);
      if (!batch) {
        return NextResponse.json(
          { success: false, error: "batch_not_found" },
          { status: 400 },
        );
      }
      if (batch.user_uuid !== userUuid) {
        return NextResponse.json(
          { success: false, error: "forbidden_batch" },
          { status: 403 },
        );
      }
      if (batch.mode !== "upscale" || batchIndex! > batch.output_count) {
        return NextResponse.json(
          { success: false, error: "invalid_batch_context" },
          { status: 400 },
        );
      }
    }

    generationId = moderatedTaskId() || await generationIdFor(userUuid, clientRequestId);
    const existing = await findImageGenerationByUuid(generationId);
    if (existing) return existingResponse(existing, userUuid);

    const processingCount = await countProcessingUpscaylGenerations({
      userUuid,
      model: UPSCAYL_MODEL,
    });
    if (processingCount >= userConcurrencyLimit()) {
      return NextResponse.json(
        {
          success: false,
          error: "upscayl_concurrency_limit",
          limit: userConcurrencyLimit(),
        },
        { status: 429 },
      );
    }

    const scale = normalizeUpscaylScale(body.scale);
    const faceEnhance =
      body.face_enhance === true || body.face_enhance === "true";
    const runwareEligible = (scale === 2 || scale === 4) &&
      !faceEnhance && Boolean(process.env.RUNWARE_API_KEY);
    assertAllowedUpscaylSourceUrl(imageUrl);
    const source = await inspectUpscaylSource({
      imageUrl,
      scale,
      faceEnhance,
    });

    const credits = await getUserCredits(userUuid);
    if (credits.left_credits < CreditsAmount.GenerateCost) {
      return NextResponse.json(
        { success: false, error: "insufficient_credits" },
        { status: 402 },
      );
    }

    debitTransNo = debitTransactionNo(generationId);
    creditReserved = await reserveGenerationCredits({
      user_uuid: userUuid,
      credits: CreditsAmount.GenerateCost,
      trans_no: debitTransNo,
    });
    if (!creditReserved) {
      const raced = await findImageGenerationByUuid(generationId);
      if (raced) return existingResponse(raced, userUuid);
      return NextResponse.json(
        { success: false, error: "insufficient_credits" },
        { status: 402 },
      );
    }

    const now = new Date().toISOString();
    try {
      await insertImageGeneration({
        uuid: generationId,
        user_uuid: userUuid,
        original_image_url: imageUrl,
        generated_image_url: "",
        theme: "Upscayl",
        elements: `${scale}x${faceEnhance ? ", face enhance" : ""}`,
        status: ImageGenerationStatus.Processing,
        credits_used: CreditsAmount.GenerateCost,
        created_at: now,
        updated_at: now,
        tool_type: "upscayl",
        provider: runwareEligible ? "runware" : UPSCAYL_PROVIDER,
        model: UPSCAYL_MODEL,
        actual_provider: runwareEligible ? "runware" : UPSCAYL_PROVIDER,
        actual_model: runwareEligible ? RUNWARE_UPSCALE_MODEL : `${UPSCAYL_MODEL}:${UPSCAYL_MODEL_VERSION}`,
        active_attempt_no: 1,
        active_attempt_started_at: now,
        provider_last_state: "starting",
        provider_poll_failures: 0,
        fallback_status: "none",
        refund_status: "none",
        batch_id: batchId,
        batch_index:
          typeof batchIndex === "number" ? batchIndex : undefined,
        credit_trans_no: debitTransNo,
        request_params: await prepareImageHubParams({
          prompt: "Upscale image",
          mode: "upscale",
          aspectRatio: "auto",
          imageSize: `${scale}x`,
          publicImageUrls: [imageUrl],
          requestedModel: UPSCAYL_MODEL,
          grsaiModel: UPSCAYL_MODEL,
          kieFallbackModel: UPSCAYL_MODEL,
          tool: "upscayl",
          upscaleScale: scale,
          faceEnhance,
        }, userUuid),
        source_metadata: {
          tool: "upscayl",
          input_width: source.width,
          input_height: source.height,
          input_bytes: source.bytes,
          input_content_type: source.contentType,
          scale,
          face_enhance: faceEnhance,
        },
        provider_attempts: [
          {
            attemptNo: 1,
            role: "primary",
            provider: runwareEligible ? "runware" : "replicate",
            model: runwareEligible ? RUNWARE_UPSCALE_MODEL : `${UPSCAYL_MODEL}:${UPSCAYL_MODEL_VERSION}`,
            event: "upscayl_attempt_starting",
            status: "starting",
            trigger: "user_request",
            source: "submission",
            occurredAt: now,
          },
        ],
      });
      recordInserted = true;
    } catch (insertError) {
      const raced = await findImageGenerationByUuid(generationId);
      if (raced) return existingResponse(raced, userUuid);
      throw insertError;
    }

    const withinConcurrencyLimit = runwareEligible ||
      await isUpscaylGenerationWithinConcurrencyLimit({
        generationUuid: generationId,
        userUuid,
        model: UPSCAYL_MODEL,
        limit: userConcurrencyLimit(),
      });
    if (!withinConcurrencyLimit) {
      const record = await findImageGenerationByUuid(generationId);
      const refund = record
        ? await failImageGenerationAndRefundOnce({
            record,
            errorCode: "upscayl_concurrency_limit",
            providerCode: "concurrency_limit",
            providerMessage:
              "The per-user Upscayl processing limit was reached",
            stage: "upscayl_concurrency_guard",
            provider: "replicate",
            attemptNo: 1,
            event: {
              attemptNo: 1,
              role: "primary",
              provider: "replicate",
              model: `${UPSCAYL_MODEL}:${UPSCAYL_MODEL_VERSION}`,
              event: "upscayl_concurrency_rejected",
              status: "failed",
              outcome: "rejected",
              trigger: "user_request",
              source: "submission",
              occurredAt: new Date().toISOString(),
            },
          })
        : { refunded: false };
      return NextResponse.json(
        {
          success: false,
          status: "failed",
          error: "upscayl_concurrency_limit",
          confirmed_failure: true,
          refunded: refund.refunded,
          generation_id: generationId,
        },
        { status: 429 },
      );
    }

    const hubParent = await findImageGenerationByUuid(generationId);
    if (hubParent?.request_params?.hubModel) return existingResponse(await admitImageHub(hubParent), userUuid);

    if (runwareEligible) {
      try {
        const prediction = await createRunwareUpscaylPrediction({
          imageUrl,
          scale,
          webhookUrl: await getRunwareUpscaleWebhookUrl(
            generationId, process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin,
          ),
        });
        await attachRunwareUpscaylTaskIfActive(generationId, prediction.id);
        return NextResponse.json({
          success: true, status: "processing", generation_id: generationId,
          prediction_id: prediction.id, credits_reserved: true,
        }, { status: 202 });
      } catch (error) {
        if (error instanceof RunwareSubmissionUnknownError) {
          await attachRunwareUpscaylTaskIfActive(generationId, error.taskId).catch(() => undefined);
          await updateImageGeneration(generationId, {
            provider_last_state: "create_outcome_unknown",
            provider_error_code: "provider_outcome_unknown",
            provider_error_stage: "runware_create",
            provider_error_at: new Date().toISOString(),
          });
          return NextResponse.json({
            success: true, status: "processing", code: "provider_outcome_unknown",
            generation_id: generationId, credits_reserved: true,
          }, { status: 202 });
        }
        if (error instanceof RunwareSubmissionRejectedError) {
          const current = await findImageGenerationByUuid(generationId);
          if (current) {
            await startRunwareUpscaylFallback({
              generation: current,
              reason: error.message,
              webhookBaseUrl: process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin,
              source: "submission",
            });
            return existingResponse((await findImageGenerationByUuid(generationId)) || current, userUuid);
          }
        }
        throw error;
      }
    }

    try {
      const prediction = await createUpscaylPrediction({
        imageUrl,
        scale,
        faceEnhance,
        generationId,
        webhookBaseUrl:
          process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin,
      });
      const attached = await attachReplicatePredictionIfActive(
        generationId,
        prediction.id,
      );
      if (!attached) {
        throw new Error("replicate_prediction_conflict");
      }

      return NextResponse.json(
        {
          success: true,
          status: "processing",
          generation_id: generationId,
          prediction_id: prediction.id,
          credits_reserved: true,
        },
        { status: 202 },
      );
    } catch (providerError) {
      let finalProviderError = providerError;
      if (isRetryableReplicateCreateError(providerError) &&
          (providerError.attempts || 1) < REPLICATE_CREATE_MAX_ATTEMPTS) {
        const retryClaim = await claimReplicateCreateRetry({
          generationUuid: generationId,
          expectedAttemptNo: 1,
          providerErrorCode: String(providerError.status || "transient"),
          providerErrorMessage: providerError.message,
        });
        if (!retryClaim) {
          const latest = await findImageGenerationByUuid(generationId);
          if (latest) return existingResponse(latest, userUuid);
          throw providerError;
        }

        await appendImageProviderAttemptEvent(generationId, {
          attemptNo: 1,
          role: "primary",
          provider: "replicate",
          model: `${UPSCAYL_MODEL}:${UPSCAYL_MODEL_VERSION}`,
          event: "upscayl_create_transient_failure",
          status: "failed",
          outcome: "rejected",
          trigger: "provider_transient_failure",
          source: "submission",
          errorCode: String(providerError.status || "transient"),
          errorMessage: providerError.message.slice(0, 500),
          occurredAt: new Date().toISOString(),
        }).catch(() => undefined);
        await appendImageProviderAttemptEvent(generationId, {
          attemptNo: 2,
          role: "retry",
          provider: "replicate",
          model: `${UPSCAYL_MODEL}:${UPSCAYL_MODEL_VERSION}`,
          event: "upscayl_create_retry_starting",
          status: "starting",
          trigger: "provider_transient_failure",
          source: "submission",
          occurredAt: new Date().toISOString(),
        }).catch(() => undefined);

        try {
          const retriedPrediction = await createUpscaylPrediction({
            imageUrl,
            scale,
            faceEnhance,
            generationId,
            maxAttempts: REPLICATE_CREATE_MAX_ATTEMPTS - (providerError.attempts || 1),
            webhookBaseUrl:
              process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin,
          });
          const attached = await attachReplicatePredictionIfActive(
            generationId,
            retriedPrediction.id,
          );
          if (!attached) {
            throw new Error("replicate_retry_prediction_conflict");
          }
          await appendImageProviderAttemptEvent(generationId, {
            attemptNo: 2,
            role: "retry",
            provider: "replicate",
            model: `${UPSCAYL_MODEL}:${UPSCAYL_MODEL_VERSION}`,
            externalTaskId: retriedPrediction.id,
            event: "upscayl_create_retry_created",
            status: "processing",
            outcome: "accepted",
            trigger: "provider_transient_failure",
            source: "submission",
            occurredAt: new Date().toISOString(),
          }).catch(() => undefined);
          return NextResponse.json(
            {
              success: true,
              status: "processing",
              generation_id: generationId,
              prediction_id: retriedPrediction.id,
              credits_reserved: true,
              retry_count: 1,
            },
            { status: 202 },
          );
        } catch (retryError) {
          finalProviderError = retryError;
        }
      }

      if (
        finalProviderError instanceof ReplicateUpscaylError &&
        finalProviderError.outcomeUnknown
      ) {
        await updateImageGeneration(generationId, {
          provider_last_state:
            (await findImageGenerationByUuid(generationId))
              ?.active_attempt_no === 2
              ? "retry_create_outcome_unknown"
              : "create_outcome_unknown",
          provider_error_code: "provider_outcome_unknown",
          provider_error_message: finalProviderError.message.slice(0, 1000),
          provider_error_stage: "replicate_create",
          provider_error_at: new Date().toISOString(),
        });
        return NextResponse.json(
          {
            success: true,
            status: "processing",
            code: "provider_outcome_unknown",
            generation_id: generationId,
            credits_reserved: true,
          },
          { status: 202 },
        );
      }

      const record = await findImageGenerationByUuid(generationId);
      if (record) {
        const refund = await failImageGenerationAndRefundOnce({
          record,
          errorCode: "upscayl_create_failed",
          providerCode:
            finalProviderError instanceof ReplicateUpscaylError
              ? finalProviderError.status
              : "create_failed",
          providerMessage:
            finalProviderError instanceof Error
              ? finalProviderError.message
              : String(finalProviderError),
          stage: "replicate_create",
          provider: "replicate",
          attemptNo: record.active_attempt_no || 1,
          event: {
            attemptNo: record.active_attempt_no || 1,
            role:
              (record.active_attempt_no || 1) > 1 ? "retry" : "primary",
            provider: "replicate",
            model: `${UPSCAYL_MODEL}:${UPSCAYL_MODEL_VERSION}`,
            event: "upscayl_create_failed",
            status: "failed",
            outcome: "rejected",
            trigger: "provider_configuration_failure",
            source: "submission",
            occurredAt: new Date().toISOString(),
          },
        });
        return NextResponse.json(
          {
            success: false,
            status: "failed",
            error: "upscayl_create_failed",
            confirmed_failure: true,
            refunded: refund.refunded,
            generation_id: generationId,
            credits_reserved: true,
          },
          { status: 502 },
        );
      }
      throw finalProviderError;
    }
  } catch (error) {
    if (creditReserved && !recordInserted && generationId) {
      await increaseCredits({
        user_uuid: userUuid,
        trans_type: CreditsTransType.Refund,
        credits: CreditsAmount.GenerateCost,
        expired_at: getOneYearLaterTimestr(),
        trans_no: refundTransactionNo(generationId),
      }).catch(() => undefined);
    }

    console.error("[Upscayl] generate failed", {
      requestId,
      generationId: generationId || undefined,
      error: errorLogDetails(error),
    });
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : "upscayl_generate_failed",
        confirmed_failure: false,
        request_id: requestId,
      },
      { status: 500 },
    );
  }
}

export async function POST(req: NextRequest) {
  return generateWithoutModeration(req);
}
