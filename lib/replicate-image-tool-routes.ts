import { prepareImageHubParams } from "@/lib/image-hub-params";
import { syncImageHub, admitImageHub } from "@/lib/image-hub";
import { moderatedTaskId } from '@/lib/moderation-context';
import { NextRequest, NextResponse } from "next/server";
import { resumeModeratedOutput, readModeratedTask } from '@/lib/content-moderation-output';

import { getUuid } from "@/lib/hash";
import {
  failImageGenerationAndRefundOnce,
  reconcileImageGenerationRefund,
} from "@/lib/image-generation-finalizer";
import {
  assertAllowedReplicateImageToolSourceUrl,
  createReplicateImageToolPrediction,
  finalizeReplicateImageToolGeneration,
  getReplicateImageToolPrediction,
  inspectReplicateImageToolSource,
  isRetryableReplicateImageToolCreateError,
  REPLICATE_IMAGE_TOOL_PROVIDER,
  ReplicateImageToolError,
  retryReplicateImageToolPrediction,
  type ReplicateImageToolConfig,
  type ReplicateImageToolPrediction,
  verifyReplicateImageToolWebhook,
} from "@/lib/replicate-image-tool-provider";
import { getOneYearLaterTimestr } from "@/lib/time";
import { findImageGenerationBatchByUuid } from "@/models/image-generation-batch";
import {
  attachReplicatePredictionIfActive,
  claimImageProviderPoll,
  claimReplicateCreateRetry,
  countProcessingUpscaylGenerations,
  findImageGenerationByUuid,
  ImageGenerationStatus,
  insertImageGeneration,
  isUpscaylGenerationWithinConcurrencyLimit,
  releaseReplicateImageFinalization,
  updateImageGeneration,
} from "@/models/image-generation";
import {
  CreditsAmount,
  CreditsTransType,
  getUserCredits,
  increaseCredits,
  reserveGenerationCredits,
} from "@/services/credit";
import { getUserUuid } from "@/services/user";
import type { ImageGeneration } from "@/types/image-generation";
import { REPLICATE_CREATE_MAX_ATTEMPTS } from "@/lib/replicate-create-safety";

const MAX_BATCH_INDEX = 10;
const DEFAULT_USER_CONCURRENCY_LIMIT = 2;
const PREDICTION_ATTACH_GRACE_MS = 120_000;
const PREDICTION_TIMEOUT_MS = 10 * 60_000;
const FINALIZATION_STALE_MS = 90_000;
const POLL_LEASE_MS = 15_000;

function userConcurrencyLimit(config: ReplicateImageToolConfig) {
  const envName = `${config.toolType.toUpperCase()}_USER_CONCURRENCY_LIMIT`;
  const parsed = Number.parseInt(
    process.env[envName] ||
      process.env.REPLICATE_IMAGE_TOOL_USER_CONCURRENCY_LIMIT ||
      "",
    10,
  );
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 10
    ? parsed
    : DEFAULT_USER_CONCURRENCY_LIMIT;
}

async function generationIdFor(
  config: ReplicateImageToolConfig,
  userUuid: string,
  clientRequestId: string,
) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${config.slug}:${userUuid}:${clientRequestId}`),
  );
  return `${config.slug}-${Array.from(
    new Uint8Array(digest),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("")}`;
}

function debitTransactionNo(
  config: ReplicateImageToolConfig,
  generationId: string,
) {
  return `${config.slug}-debit:${generationId}`;
}

function errorLogDetails(error: unknown) {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack };
  }
  return { message: String(error) };
}

function isExpectedToolGeneration(
  record: ImageGeneration,
  config: ReplicateImageToolConfig,
) {
  return (
    (record.actual_provider === REPLICATE_IMAGE_TOOL_PROVIDER || (record.actual_provider === "gatehub" && Boolean(record.request_params?.hubModel))) &&
    record.model === config.model &&
    record.tool_type === config.toolType
  );
}

async function existingResponse(
  generation: ImageGeneration,
  userUuid: string,
  config: ReplicateImageToolConfig,
) {
  if (
    generation.user_uuid !== userUuid ||
    !isExpectedToolGeneration(generation, config)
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
        error: generation.error_message || `${config.slug}_failed`,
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
      prediction_id: generation.replicate_prediction_id,
      credits_reserved: true,
    },
    { status: 202 },
  );
}

export async function createReplicateImageToolGeneration(
  req: NextRequest,
  config: ReplicateImageToolConfig,
) {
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
      if (batch.mode !== config.batchMode || batchIndex! > batch.output_count) {
        return NextResponse.json(
          { success: false, error: "invalid_batch_context" },
          { status: 400 },
        );
      }
    }

    generationId = moderatedTaskId() || await generationIdFor(
      config,
      userUuid,
      clientRequestId,
    );
    const existing = await findImageGenerationByUuid(generationId);
    if (existing) return existingResponse(existing, userUuid, config);

    const limit = userConcurrencyLimit(config);
    const processingCount = await countProcessingUpscaylGenerations({
      userUuid,
      model: config.model,
    });
    if (processingCount >= limit) {
      return NextResponse.json(
        { success: false, error: "upscayl_concurrency_limit", limit },
        { status: 429 },
      );
    }

    assertAllowedReplicateImageToolSourceUrl(imageUrl);
    const source = await inspectReplicateImageToolSource(imageUrl);
    const credits = await getUserCredits(userUuid);
    if (credits.left_credits < CreditsAmount.GenerateCost) {
      return NextResponse.json(
        { success: false, error: "insufficient_credits" },
        { status: 402 },
      );
    }

    debitTransNo = debitTransactionNo(config, generationId);
    creditReserved = await reserveGenerationCredits({
      user_uuid: userUuid,
      credits: CreditsAmount.GenerateCost,
      trans_no: debitTransNo,
    });
    if (!creditReserved) {
      const raced = await findImageGenerationByUuid(generationId);
      if (raced) return existingResponse(raced, userUuid, config);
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
        theme: config.theme,
        elements: config.prompt,
        status: ImageGenerationStatus.Processing,
        credits_used: CreditsAmount.GenerateCost,
        created_at: now,
        updated_at: now,
        tool_type: config.toolType,
        provider: REPLICATE_IMAGE_TOOL_PROVIDER,
        model: config.model,
        actual_provider: REPLICATE_IMAGE_TOOL_PROVIDER,
        actual_model: `${config.model}:${config.version}`,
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
          prompt: config.prompt,
          mode: config.toolType,
          aspectRatio: "auto",
          imageSize: "original",
          publicImageUrls: [imageUrl],
          requestedModel: config.model,
          grsaiModel: config.model,
          kieFallbackModel: config.model,
          tool: config.toolType,
        }, userUuid),
        source_metadata: {
          tool: config.toolType,
          input_bytes: source.bytes,
          input_content_type: source.contentType,
        },
        provider_attempts: [
          {
            attemptNo: 1,
            role: "primary",
            provider: "replicate",
            model: `${config.model}:${config.version}`,
            event: `${config.toolType}_attempt_starting`,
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
      if (raced) return existingResponse(raced, userUuid, config);
      throw insertError;
    }

    const withinConcurrencyLimit =
      await isUpscaylGenerationWithinConcurrencyLimit({
        generationUuid: generationId,
        userUuid,
        model: config.model,
        limit,
      });
    if (!withinConcurrencyLimit) {
      const record = await findImageGenerationByUuid(generationId);
      const refund = record
        ? await failImageGenerationAndRefundOnce({
            record,
            errorCode: "upscayl_concurrency_limit",
            providerCode: "concurrency_limit",
            providerMessage: "The per-user processing limit was reached",
            stage: `${config.slug}_concurrency_guard`,
            provider: "replicate",
            attemptNo: 1,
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
    if (hubParent?.request_params?.hubModel) return existingResponse(await admitImageHub(hubParent), userUuid, config);

    try {
      const prediction = await createReplicateImageToolPrediction({
        config,
        imageUrl,
        generationId,
        webhookBaseUrl:
          process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin,
      });
      const attached = await attachReplicatePredictionIfActive(
        generationId,
        prediction.id,
      );
      if (!attached) throw new Error("replicate_prediction_conflict");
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
      if (isRetryableReplicateImageToolCreateError(providerError) &&
          (providerError.attempts || 1) < REPLICATE_CREATE_MAX_ATTEMPTS) {
        const retryClaim = await claimReplicateCreateRetry({
          generationUuid: generationId,
          expectedAttemptNo: 1,
          providerErrorCode: String(providerError.status || "transient"),
          providerErrorMessage: providerError.message,
        });
        if (!retryClaim) {
          const latest = await findImageGenerationByUuid(generationId);
          if (latest) return existingResponse(latest, userUuid, config);
          throw providerError;
        }

        try {
          const retriedPrediction = await createReplicateImageToolPrediction({
            config,
            imageUrl,
            generationId,
            maxAttempts: REPLICATE_CREATE_MAX_ATTEMPTS - (providerError.attempts || 1),
            webhookBaseUrl:
              process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin,
          });
          const attached = await attachReplicatePredictionIfActive(
            generationId,
            retriedPrediction.id,
          );
          if (!attached) throw new Error("replicate_retry_prediction_conflict");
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
        finalProviderError instanceof ReplicateImageToolError &&
        finalProviderError.outcomeUnknown
      ) {
        await updateImageGeneration(generationId, {
          provider_last_state: "create_outcome_unknown",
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
          errorCode: `${config.slug}_create_failed`,
          providerCode:
            finalProviderError instanceof ReplicateImageToolError
              ? finalProviderError.status
              : "create_failed",
          providerMessage:
            finalProviderError instanceof Error
              ? finalProviderError.message
              : String(finalProviderError),
          stage: "replicate_create",
          provider: "replicate",
          attemptNo: record.active_attempt_no || 1,
        });
        return NextResponse.json(
          {
            success: false,
            status: "failed",
            error: `${config.slug}_create_failed`,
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
        trans_no: `image-refund:${generationId}`,
      }).catch(() => undefined);
    }
    console.error(`[${config.theme}] generate failed`, {
      requestId,
      generationId: generationId || undefined,
      error: errorLogDetails(error),
    });
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : `${config.slug}_generate_failed`,
        confirmed_failure: false,
        request_id: requestId,
      },
      { status: 500 },
    );
  }
}

function ageMs(value?: string) {
  if (!value) return 0;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? Date.now() - timestamp : 0;
}

async function statusResponse(
  record: ImageGeneration,
  config: ReplicateImageToolConfig,
) {
  if (
    record.status === ImageGenerationStatus.Completed &&
    record.generated_image_url
  ) {
    return NextResponse.json({
      success: true,
      status: "completed",
      image: record.generated_image_url,
      generation_id: record.uuid,
    });
  }
  if (record.status === ImageGenerationStatus.Failed) {
    const refund = await reconcileImageGenerationRefund(record);
    return NextResponse.json({
      success: false,
      status: "failed",
      error: record.error_message || `${config.slug}_failed`,
      code: record.provider_error_code || "provider_failed",
      confirmed_failure: true,
      refunded: refund.refunded,
      generation_id: record.uuid,
    });
  }
  return NextResponse.json({
    success: true,
    status: "processing",
    generation_id: record.uuid,
    provider_state: record.provider_last_state || "processing",
  });
}

async function failAndRespond(input: {
  record: ImageGeneration;
  config: ReplicateImageToolConfig;
  predictionId?: string;
  code: string;
  message: string;
  source: "polling" | "webhook";
}) {
  const refund = await failImageGenerationAndRefundOnce({
    record: input.record,
    errorCode: input.code,
    providerCode: input.code,
    providerMessage: input.message,
    stage: `replicate_${input.source}`,
    provider: "replicate",
    attemptNo: input.record.active_attempt_no || 1,
    externalTaskId: input.predictionId,
  });
  return NextResponse.json({
    success: false,
    status: "failed",
    error: input.message,
    code: input.code,
    confirmed_failure: true,
    refunded: refund.refunded,
    generation_id: input.record.uuid,
  });
}

export async function getReplicateImageToolGenerationStatus(
  req: NextRequest,
  config: ReplicateImageToolConfig,
) {
  const userUuid = await getUserUuid();
  if (!userUuid) {
    return NextResponse.json(
      { success: false, error: "authentication_required" },
      { status: 401 },
    );
  }

  try {
    const generationId = req.nextUrl.searchParams.get("generation_id") || "";
    if (!generationId) {
      return NextResponse.json(
        { success: false, error: "missing_generation_id" },
        { status: 400 },
      );
    }
    let record = await findImageGenerationByUuid(generationId);
    if (!record) {
      return NextResponse.json(
        { success: false, error: "generation_not_found" },
        { status: 404 },
      );
    }
    if (record.user_uuid !== userUuid) {
      return NextResponse.json(
        { success: false, error: "forbidden" },
        { status: 403 },
      );
    }
    if (!isExpectedToolGeneration(record, config)) {
      return NextResponse.json(
        { success: false, error: "invalid_generation_type" },
        { status: 400 },
      );
    }
    if (record.request_params?.hubModel) return statusResponse(await syncImageHub(record), config);
    if (
      record.status === ImageGenerationStatus.Completed ||
      record.status === ImageGenerationStatus.Failed
    ) {
      return statusResponse(record, config);
    }
    if (record.status === ImageGenerationStatus.Moderating) {
      await resumeModeratedOutput(record.uuid);
      return statusResponse(await readModeratedTask('image',record.uuid), config);
    }

    if (
      record.provider_last_state === "finalizing" &&
      ageMs(record.updated_at) < FINALIZATION_STALE_MS
    ) {
      return statusResponse(record, config);
    }
    if (
      record.provider_last_state === "finalizing" &&
      ageMs(record.updated_at) >= FINALIZATION_STALE_MS &&
      record.active_external_task_id
    ) {
      await releaseReplicateImageFinalization({
        generationUuid: record.uuid,
        predictionId: record.active_external_task_id,
        error: "stale_finalization_released",
      });
      record = (await findImageGenerationByUuid(record.uuid)) || record;
    }

    const predictionId =
      record.replicate_prediction_id || record.active_external_task_id;
    if (!predictionId) {
      if (
        ageMs(record.active_attempt_started_at || record.created_at) >
        PREDICTION_ATTACH_GRACE_MS
      ) {
        return failAndRespond({
          record,
          config,
          code: "provider_task_missing",
          message: `${config.theme} task could not be confirmed`,
          source: "polling",
        });
      }
      return statusResponse(record, config);
    }
    if (
      ageMs(record.active_attempt_started_at || record.created_at) >
      PREDICTION_TIMEOUT_MS
    ) {
      return failAndRespond({
        record,
        config,
        predictionId,
        code: "provider_timeout",
        message: `${config.theme} task timed out`,
        source: "polling",
      });
    }

    const claimed = await claimImageProviderPoll({
      generationUuid: record.uuid,
      attemptNo: record.active_attempt_no || 1,
      externalTaskId: predictionId,
      leaseUntil: new Date(Date.now() + POLL_LEASE_MS).toISOString(),
    });
    if (!claimed) {
      return statusResponse(
        (await findImageGenerationByUuid(record.uuid)) || record,
        config,
      );
    }

    try {
      const prediction = await getReplicateImageToolPrediction(predictionId);
      if (prediction.status === "succeeded" && prediction.output) {
        const finalized = await finalizeReplicateImageToolGeneration({
          config,
          generation: claimed,
          prediction,
          source: "polling",
        });
        if (finalized.status === "completed") {
          return NextResponse.json({
            success: true,
            status: "completed",
            image: finalized.image,
            generation_id: claimed.uuid,
          });
        }
      } else if (
        prediction.status === "failed" ||
        prediction.status === "canceled"
      ) {
        if (prediction.status === "failed") {
          const retried = await retryReplicateImageToolPrediction({
            config,
            generation: claimed,
            prediction,
            webhookBaseUrl:
              process.env.NEXT_PUBLIC_BASE_URL || req.nextUrl.origin,
            source: "polling",
          });
          if (retried.handled) {
            return statusResponse(
              retried.record ||
                (await findImageGenerationByUuid(claimed.uuid)) ||
                claimed,
              config,
            );
          }
        }
        return failAndRespond({
          record: claimed,
          config,
          predictionId,
          code:
            prediction.status === "canceled"
              ? "provider_canceled"
              : "provider_failed",
          message:
            typeof prediction.error === "string"
              ? prediction.error
              : `${config.theme} task ${prediction.status}`,
          source: "polling",
        });
      }

      await updateImageGeneration(claimed.uuid, {
        provider_last_state: prediction.status || "processing",
        provider_poll_failures: 0,
        provider_next_poll_at: new Date(Date.now() + 3_000).toISOString(),
      });
    } catch (error) {
      await updateImageGeneration(claimed.uuid, {
        provider_last_state: "query_failed",
        provider_poll_failures: (claimed.provider_poll_failures || 0) + 1,
        provider_next_poll_at: new Date(Date.now() + 10_000).toISOString(),
        provider_error_code: "provider_poll_failed",
        provider_error_message:
          error instanceof Error ? error.message.slice(0, 1000) : String(error),
        provider_error_stage: "replicate_polling",
        provider_error_at: new Date().toISOString(),
      });
    }

    return statusResponse(
      (await findImageGenerationByUuid(claimed.uuid)) || claimed,
      config,
    );
  } catch (error) {
    console.error(`[${config.theme}] status failed`, error);
    return NextResponse.json(
      {
        success: false,
        status: "processing",
        error: "status_temporarily_unavailable",
        confirmed_failure: false,
      },
      { status: 503 },
    );
  }
}

export async function handleReplicateImageToolWebhook(
  req: NextRequest,
  config: ReplicateImageToolConfig,
) {
  const generationId = req.nextUrl.searchParams.get("generation_id") || "";
  try {
    const rawBody = await req.text();
    const verified = await verifyReplicateImageToolWebhook({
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

    const prediction = JSON.parse(rawBody) as ReplicateImageToolPrediction;
    if (!prediction.id || !prediction.status) {
      return NextResponse.json(
        { success: false, error: "invalid_prediction_payload" },
        { status: 400 },
      );
    }
    if (prediction.model && prediction.model !== config.model) {
      return NextResponse.json(
        { success: false, error: "prediction_model_mismatch" },
        { status: 409 },
      );
    }

    let record = await findImageGenerationByUuid(generationId);
    if (record?.request_params?.hubModel) return NextResponse.json({ success: true });
    if (!record || !isExpectedToolGeneration(record, config)) {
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
      await finalizeReplicateImageToolGeneration({
        config,
        generation: record,
        prediction,
        source: "webhook",
      });
    } else if (
      prediction.status === "failed" ||
      prediction.status === "canceled"
    ) {
      if (prediction.status === "failed") {
        const retried = await retryReplicateImageToolPrediction({
          config,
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
            : `${config.theme} task ${prediction.status}`,
        stage: "replicate_webhook",
        provider: "replicate",
        attemptNo: record.active_attempt_no || 1,
        externalTaskId: prediction.id,
      });
    } else {
      await updateImageGeneration(record.uuid, {
        provider_last_state: prediction.status,
        provider_poll_failures: 0,
        provider_next_poll_at: new Date(Date.now() + 3_000).toISOString(),
      });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(`[${config.theme}] webhook failed`, {
      generationId,
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { success: false, error: "webhook_processing_failed" },
      { status: 500 },
    );
  }
}

export async function trackReplicateImageToolDownload(
  req: NextRequest,
  config: ReplicateImageToolConfig,
) {
  const userUuid = await getUserUuid();
  if (!userUuid) {
    return NextResponse.json(
      { success: false, error: "authentication_required" },
      { status: 401 },
    );
  }
  try {
    const body = await req.json();
    const generationId =
      typeof body.generation_id === "string" ? body.generation_id : "";
    const record = generationId
      ? await findImageGenerationByUuid(generationId)
      : undefined;
    if (!record) {
      return NextResponse.json(
        { success: false, error: "generation_not_found" },
        { status: 404 },
      );
    }
    if (record.user_uuid !== userUuid) {
      return NextResponse.json(
        { success: false, error: "forbidden" },
        { status: 403 },
      );
    }
    if (
      !isExpectedToolGeneration(record, config) ||
      record.status !== ImageGenerationStatus.Completed
    ) {
      return NextResponse.json(
        { success: false, error: "invalid_generation_type" },
        { status: 400 },
      );
    }
    if (!record.downloaded_at) {
      await updateImageGeneration(record.uuid, {
        downloaded_at: new Date().toISOString(),
      });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(`[${config.theme}] download tracking failed`, error);
    return NextResponse.json(
      { success: false, error: "download_tracking_failed" },
      { status: 500 },
    );
  }
}
