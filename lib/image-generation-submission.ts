import { imageHubModel, imageHubCanary } from "@/lib/image-hub-policy";
import { submittedTaskId } from '@/lib/generation-submission-context';
import { moderatedTaskId } from '@/lib/moderation-context';
import { getUuid } from "@/lib/hash";
import { getOneYearLaterTimestr } from "@/lib/time";
import {
  findImageGenerationByUuid,
  ImageGenerationStatus,
  insertImageGeneration,
} from "@/models/image-generation";
import {
  CreditsAmount,
  CreditsTransType,
  increaseCredits,
  reserveGenerationCredits,
} from "@/services/credit";
import type {
  ImageGeneration,
  ImageGenerationRequestParams,
  ImageProviderAttemptEvent,
} from "@/types/image-generation";
type SubmissionTarget = { provider: ImageProviderAttemptEvent["provider"]; model: string };

const LOG_PREFIX = "[ImageRouter]";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizedErrorCode(error: unknown) {
  const value = error instanceof Error ? error.message : String(error || "");
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 100) || "generation_record_failed"
  );
}

export function generationIdFromClientRequest(value: unknown) {
  return submittedTaskId() || moderatedTaskId() || (typeof value === "string" && UUID_PATTERN.test(value) ? value : getUuid());
}

export async function createImageGenerationParent(input: {
  generationId: string;
  userUuid: string;
  route: { key: string; primary: SubmissionTarget; fallback?: SubmissionTarget; finalFallback?: SubmissionTarget; ultimateFallback?: SubmissionTarget };
  params: ImageGenerationRequestParams;
  elements?: string;
  batchId?: string;
  batchIndex?: number;
  credits?: number;
}) {
  const existing = await findImageGenerationByUuid(input.generationId);
  if (existing) {
    if (existing.user_uuid !== input.userUuid) {
      throw new Error("generation_id_conflict");
    }
    console.info(LOG_PREFIX, {
      event: "generation_record_reused",
      generationId: input.generationId,
      userUuid: input.userUuid,
      status: existing.status,
      provider: existing.actual_provider || existing.provider,
      attemptNo: existing.active_attempt_no || 1,
    });
    return { record: existing, created: false as const };
  }

  const hubModel = imageHubModel(input.params);
  if (hubModel && process.env.IMAGE_HUB_ENABLED === "true") {
    const { findUserByUuid } = await import("@/models/user");
    const user = await findUserByUuid(input.userUuid);
    if (user?.email && imageHubCanary(user.email, process.env)) {
      input.params = { ...input.params, hubModel };
    }
  }

  const creditCost = input.credits ?? CreditsAmount.GenerateCost;
  if (!Number.isSafeInteger(creditCost) || creditCost <= 0) throw new Error("invalid_credit_cost");
  const creditTransNo = `image-generate:${input.generationId}`;
  const reserved = await reserveGenerationCredits({
    user_uuid: input.userUuid,
    credits: creditCost,
    trans_no: creditTransNo,
  });
  if (!reserved) throw new Error("insufficient_credits");
  console.info(LOG_PREFIX, {
    event: "generation_credits_reserved",
    generationId: input.generationId,
    userUuid: input.userUuid,
    credits: creditCost,
    transactionNo: creditTransNo,
  });

  const now = new Date().toISOString();
  const startingEvent: ImageProviderAttemptEvent = {
    attemptNo: 1,
    role: "primary",
    provider: input.params.hubModel ? "gatehub" : input.route.primary.provider,
    model: input.params.hubModel || input.route.primary.model,
    event: "image_attempt_starting",
    status: "starting",
    trigger: "user_request",
    source: "submission",
    occurredAt: now,
  };
  const record: ImageGeneration = {
    uuid: input.generationId,
    user_uuid: input.userUuid,
    original_image_url: input.params.publicImageUrls.length
      ? JSON.stringify(input.params.publicImageUrls)
      : undefined,
    generated_image_url: "",
    theme: "AI Generated",
    elements: input.elements || input.params.prompt,
    status: ImageGenerationStatus.Processing,
    credits_used: creditCost,
    created_at: now,
    updated_at: now,
    provider: input.route.primary.provider,
    model: input.route.primary.model,
    actual_provider: input.params.hubModel ? "gatehub" : input.route.primary.provider,
    actual_model: input.params.hubModel || input.route.primary.model,
    active_attempt_no: 1,
    active_attempt_started_at: now,
    fallback_status: "none",
    refund_status: "none",
    provider_attempts: [startingEvent],
    provider_error_details: {
      routeStageIndex: 0,
      routeStageAttemptNo: 1,
    },
    request_params: input.params,
    ...(["selected-image-v1", "face-swap-v1"].includes(input.params.runtime || "") ? { provider_last_state: "ready" } : {}),
    batch_id: input.batchId,
    batch_index: input.batchIndex,
    credit_trans_no: creditTransNo,
  };

  try {
    await insertImageGeneration(record);
    console.info(LOG_PREFIX, {
      event: "generation_record_created",
      generationId: input.generationId,
      userUuid: input.userUuid,
      route: input.route.key,
      provider: input.route.primary.provider,
      model: input.route.primary.model,
      hasFallback: Boolean(input.route.fallback),
      hasFinalFallback: Boolean(input.route.finalFallback),
      hasUltimateFallback: Boolean(input.route.ultimateFallback),
    });
    return { record, created: true as const };
  } catch (error) {
    const raced = await findImageGenerationByUuid(input.generationId);
    if (raced?.user_uuid === input.userUuid) {
      return { record: raced, created: false as const };
    }
    await increaseCredits({
      user_uuid: input.userUuid,
      trans_type: CreditsTransType.Refund,
      credits: creditCost,
      expired_at: getOneYearLaterTimestr(),
      trans_no: `image-refund:${input.generationId}`,
    }).catch(() => undefined);
    console.error(LOG_PREFIX, {
      event: "generation_record_create_failed_refund_requested",
      generationId: input.generationId,
      userUuid: input.userUuid,
      errorCode: normalizedErrorCode(error),
    });
    throw error;
  }
}
