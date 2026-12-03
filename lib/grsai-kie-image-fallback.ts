import {
  appendImageProviderAttemptEvent,
  claimGrsaiImageRetry,
  claimImageProviderFallback,
  findImageGenerationByUuid,
  ImageGenerationStatus,
  updateImageGeneration,
} from "@/models/image-generation";
import { getSupabaseClient, getTableName } from "@/models/db";
import {
  createGrsaiImageTask,
  createKieImageTask,
  getKieFallbackModel,
  GRSAI_PRIMARY_IMAGE_MODEL,
  ProviderCreateResult,
  ProviderTaskStatus,
} from "@/lib/image-provider-adapters";
import { buildSignedKieImageWebhookUrl } from "@/services/kie-image-webhook-signing";
import { buildImageFallbackCallbackUrl } from "@/lib/image-fallback-callback-signing";
import {
  failImageGenerationAndRefundOnce,
} from "@/lib/image-generation-finalizer";
import {
  ImageGeneration,
  ImageGenerationRequestParams,
  ImageProviderAttemptEvent,
} from "@/types/image-generation";

const LOG_PREFIX = "[ImageProviderFallback]";
// Only an explicit, pre-task GRS-AI create rejection may be retried once.
// Once GRS-AI has accepted a task id, failures and timeouts go straight to KIE.
const MAX_GRSAI_RETRIES = 1;
const MAX_KIE_RETRIES = 1;
const FALLBACK_CLAIM_DELAYS_MS = [0, 75, 200];
const KIE_RETRY_MARKER = "[kie-image-auto-retry:";

type TransitionSource = "submission" | "polling" | "webhook";

function truncate(value: unknown, maxLength = 500) {
  const text =
    value instanceof Error
      ? value.message
      : value === undefined || value === null
        ? ""
        : String(value);
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function storedImageUrls(value?: string) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (url): url is string => typeof url === "string" && /^https?:\/\//i.test(url)
      );
    }
  } catch {
    // Backward-compatible single URL follows.
  }
  return /^https?:\/\//i.test(value) ? [value] : [];
}

export function requestParamsFromRecord(
  record: ImageGeneration
): ImageGenerationRequestParams {
  if (record.request_params?.prompt) {
    const normalized = {
      ...record.request_params,
      grsaiModel: GRSAI_PRIMARY_IMAGE_MODEL,
    };
    return {
      ...normalized,
      kieFallbackModel: getKieFallbackModel(normalized),
    };
  }
  const publicImageUrls = storedImageUrls(record.original_image_url);
  const mode = publicImageUrls.length ? "edit" : "t2i";
  const normalized: ImageGenerationRequestParams = {
    prompt: record.elements || "AI Generated",
    mode,
    aspectRatio: "auto",
    imageSize: process.env.GRSAI_IMAGE_SIZE || "1K",
    publicImageUrls,
    requestedModel: record.model || GRSAI_PRIMARY_IMAGE_MODEL,
    grsaiModel: GRSAI_PRIMARY_IMAGE_MODEL,
    kieFallbackModel: "",
  };
  return {
    ...normalized,
    kieFallbackModel: getKieFallbackModel(normalized),
  };
}

function attemptRole(attemptNo: number, provider: "grsai" | "kie") {
  if (provider === "kie") return "fallback" as const;
  return attemptNo === 1 ? ("primary" as const) : ("retry" as const);
}

function event(input: {
  record: ImageGeneration;
  provider: "grsai" | "kie";
  event: string;
  status: ImageProviderAttemptEvent["status"];
  source: TransitionSource | "finalizer";
  trigger: ImageProviderAttemptEvent["trigger"];
  attemptNo?: number;
  externalTaskId?: string;
  failedExternalTaskId?: string;
  outcome?: ImageProviderAttemptEvent["outcome"];
  code?: string;
  message?: string;
}): ImageProviderAttemptEvent {
  const attemptNo = input.attemptNo || input.record.active_attempt_no || 1;
  return {
    attemptNo,
    role: attemptRole(attemptNo, input.provider),
    provider: input.provider,
    model:
      input.provider === "kie"
        ? input.record.actual_model || getKieFallbackModel(requestParamsFromRecord(input.record))
        : input.record.actual_model || input.record.model,
    externalTaskId: input.externalTaskId,
    failedExternalTaskId: input.failedExternalTaskId,
    activeExternalTaskId: input.record.active_external_task_id,
    event: input.event,
    status: input.status,
    outcome: input.outcome,
    trigger: input.trigger,
    source: input.source,
    errorCode: input.code,
    errorMessage: input.message ? truncate(input.message) : undefined,
    occurredAt: new Date().toISOString(),
  };
}

function fallbackEnabled() {
  return process.env.IMAGE_GRS_KIE_FALLBACK_ENABLED !== "false";
}

function grsaiFailureKind(code: unknown, message: string) {
  const normalized = `${String(code || "")} ${message}`.toLowerCase();
  if (
    /policy|prohibited|violate|sensitive|nsfw|content.?block/.test(normalized)
  ) return "policy";
  if (/image format|invalid image|format is incorrect/.test(normalized)) {
    return "image_format";
  }
  if (
    /task.?missing|task not found|timeout|rate.?limit|temporar|unavailable|internal/.test(
      normalized
    ) ||
    ["408", "429", "500", "501", "502", "503", "504", "-22"].includes(
      String(code)
    )
  ) {
    return "transient";
  }
  // An asynchronous provider task is known to have failed, so another task can
  // be created safely unless the failure is deterministic.
  return "provider_failure";
}

function clientErrorCode(kind: ReturnType<typeof grsaiFailureKind>) {
  if (kind === "policy") return "generation_policy_refunded";
  if (kind === "image_format") return "generation_image_format_refunded";
  if (kind === "transient") return "generation_timeout_refunded";
  return "generation_failed_refunded";
}

function kieFailureKind(code: unknown, message: string) {
  const normalized = `${String(code || "")} ${message}`.toLowerCase();
  if (/policy|prohibited|violate|sensitive|nsfw|flagged/.test(normalized)) {
    return "policy";
  }
  if (/image format|invalid image|format is incorrect/.test(normalized)) {
    return "image_format";
  }
  if (
    /timeout|rate.?limit|temporar|unavailable|internal|try again/.test(normalized) ||
    ["408", "429", "455", "500", "501", "502", "503", "504"].includes(
      String(code)
    )
  ) {
    return "transient";
  }
  return "provider_failure";
}

function kieRetryCount(errorMessage?: string) {
  const match = errorMessage?.match(/\[kie-image-auto-retry:(\d+)\]/);
  return match ? Number.parseInt(match[1], 10) || 0 : 0;
}

async function activateGrsaiAttempt(
  record: ImageGeneration,
  externalTaskId: string,
  source: TransitionSource
) {
  let query = getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      grsai_task_id: externalTaskId,
      active_external_task_id: externalTaskId,
      actual_provider: "grsai",
      actual_model: requestParamsFromRecord(record).grsaiModel,
      grsai_retry_claimed_at: null,
      provider_last_state: "processing",
      provider_next_poll_at: null,
      provider_poll_failures: 0,
      updated_at: new Date().toISOString(),
    })
    .eq("uuid", record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", "grsai")
    .eq("active_attempt_no", record.active_attempt_no || 1)
    .is("active_external_task_id", null);
  if (record.grsai_retry_count !== undefined) {
    query = query.eq("grsai_retry_count", record.grsai_retry_count);
  }
  const { data, error } = await query.select("*");
  if (error) throw error;
  const activated = data?.[0] as ImageGeneration | undefined;
  if (!activated) return undefined;

  await appendImageProviderAttemptEvent(
    record.uuid,
    event({
      record: activated,
      provider: "grsai",
      event: "image_attempt_created",
      status: "processing",
      source,
      trigger: source === "submission" ? "user_request" : "provider_transient_failure",
      externalTaskId,
      outcome: "accepted",
    })
  ).catch((error) =>
    console.error(LOG_PREFIX, {
      event: "grsai_attempt_event_append_failed",
      generationId: record.uuid,
      error: truncate(error),
    })
  );
  return activated;
}

async function clearFailedGrsaiCreateClaim(
  record: ImageGeneration,
  result: Extract<ProviderCreateResult, { outcome: "rejected" }>,
  source: TransitionSource
) {
  await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      grsai_retry_claimed_at: null,
      provider_error_code: result.code,
      provider_error_message: truncate(result.message, 1000),
      provider_error_stage: "grsai_create",
      provider_error_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("uuid", record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", "grsai")
    .eq("active_attempt_no", record.active_attempt_no || 1)
    .is("active_external_task_id", null);

  await appendImageProviderAttemptEvent(
    record.uuid,
    event({
      record,
      provider: "grsai",
      event: "image_attempt_create_failed",
      status: "failed",
      source,
      trigger: "provider_transient_failure",
      outcome: "rejected",
      code: result.code,
      message: result.message,
    })
  ).catch(() => undefined);
}

async function submitClaimedGrsaiAttempt(
  record: ImageGeneration,
  source: TransitionSource
): Promise<ImageGeneration | undefined> {
  const result = await createGrsaiImageTask(requestParamsFromRecord(record));
  if (result.outcome === "accepted") {
    return activateGrsaiAttempt(record, result.externalTaskId, source);
  }

  if (result.outcome === "unknown") {
    await appendImageProviderAttemptEvent(
      record.uuid,
      event({
        record,
        provider: "grsai",
        event: "image_attempt_create_unknown",
        status: "unknown",
        source,
        trigger: "provider_outcome_unknown",
        outcome: "unknown",
        code: result.code,
        message: result.message,
      })
    ).catch(() => undefined);
    return startKieFallback({
      record,
      failedExternalTaskId: undefined,
      code: result.code,
      message: result.message,
      source,
      allowEarly: true,
    });
  }

  await clearFailedGrsaiCreateClaim(record, result, source);
  const refreshed = (await findImageGenerationByUuid(record.uuid)) || record;
  if (result.retryable) {
    return handleGrsaiFailure({
      record: refreshed,
      failedExternalTaskId: undefined,
      code: result.code,
      message: result.message,
      source,
    });
  }

  if (
    result.code === "grsai_api_key_missing" ||
    result.code === "grsai_http_401" ||
    result.code === "grsai_http_403"
  ) {
    return startKieFallback({
      record: refreshed,
      failedExternalTaskId: undefined,
      code: result.code,
      message: result.message,
      source,
      allowEarly: true,
    });
  }

  const rejectedKind = grsaiFailureKind(result.code, result.message);
  await failImageGenerationAndRefundOnce({
    record: refreshed,
    errorCode: clientErrorCode(rejectedKind),
    providerCode: result.code,
    providerMessage: result.message,
    stage: "grsai_create_rejected",
    provider: "grsai",
    attemptNo: refreshed.active_attempt_no || 1,
    event: event({
      record: refreshed,
      provider: "grsai",
      event: "image_generation_final_failed",
      status: "failed",
      source: "finalizer",
      trigger: "provider_transient_failure",
      code: result.code,
      message: result.message,
    }),
  });
  return findImageGenerationByUuid(record.uuid);
}

export async function startInitialGrsaiAttempt(record: ImageGeneration) {
  return submitClaimedGrsaiAttempt(record, "submission");
}

export async function handleGrsaiFailure(input: {
  record: ImageGeneration;
  failedExternalTaskId?: string;
  code?: unknown;
  message: string;
  source: TransitionSource;
}) {
  const kind = grsaiFailureKind(input.code, input.message);
  if (kind === "policy" || kind === "image_format") {
    await failImageGenerationAndRefundOnce({
      record: input.record,
      errorCode: clientErrorCode(kind),
      providerCode: input.code,
      providerMessage: input.message,
      stage: `grsai_${input.source}_deterministic_failure`,
      provider: "grsai",
      attemptNo: input.record.active_attempt_no || 1,
      externalTaskId: input.failedExternalTaskId,
      event: event({
        record: input.record,
        provider: "grsai",
        event: "image_generation_final_failed",
        status: "failed",
        source: "finalizer",
        trigger: "provider_transient_failure",
        failedExternalTaskId: input.failedExternalTaskId,
        code: String(input.code || kind),
        message: input.message,
      }),
    });
    return findImageGenerationByUuid(input.record.uuid);
  }

  const retryCount = input.record.grsai_retry_count || 0;
  const canRetryCreate = !input.failedExternalTaskId;
  if (canRetryCreate && retryCount < MAX_GRSAI_RETRIES) {
    const nextAttemptNo = (input.record.active_attempt_no || 1) + 1;
    const claimed = await claimGrsaiImageRetry({
      generationUuid: input.record.uuid,
      failedExternalTaskId: input.failedExternalTaskId,
      expectedAttemptNo: input.record.active_attempt_no || 1,
      expectedRetryCount: retryCount,
      event: event({
        record: { ...input.record, active_attempt_no: nextAttemptNo },
        provider: "grsai",
        event: "image_retry_claimed",
        status: "starting",
        source: input.source,
        trigger: "provider_transient_failure",
        attemptNo: nextAttemptNo,
        failedExternalTaskId: input.failedExternalTaskId,
        code: String(input.code || kind),
        message: input.message,
      }),
    });
    if (claimed) return submitClaimedGrsaiAttempt(claimed, input.source);

    const refreshed = await findImageGenerationByUuid(input.record.uuid);
    if (!refreshed) return undefined;
    if (
      refreshed.active_external_task_id &&
      refreshed.active_external_task_id !== input.failedExternalTaskId
    ) {
      console.info(LOG_PREFIX, {
        event: "grsai_retry_stale_ignored",
        generationId: input.record.uuid,
        failedExternalTaskId: input.failedExternalTaskId,
        activeExternalTaskId: refreshed.active_external_task_id,
      });
      return refreshed;
    }
    if (refreshed.fallback_status === "starting" || refreshed.fallback_status === "processing") {
      return refreshed;
    }
    return refreshed;
  }

  return startKieFallback({
    record: input.record,
    failedExternalTaskId: input.failedExternalTaskId,
    code: String(input.code || kind),
    message: input.message,
    source: input.source,
    // An accepted GRS task must not create another GRS task. Switch to KIE
    // immediately on its terminal failure or timeout.
    allowEarly: Boolean(input.failedExternalTaskId),
  });
}

async function activateKieAttempt(
  record: ImageGeneration,
  externalTaskId: string,
  source: TransitionSource
) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      kie_task_id: externalTaskId,
      active_external_task_id: externalTaskId,
      actual_provider: "kie",
      actual_model: getKieFallbackModel(requestParamsFromRecord(record)),
      fallback_status:
        record.provider === "grsai" ? "processing" : record.fallback_status || "none",
      provider_last_state: "processing",
      provider_next_poll_at: null,
      provider_poll_failures: 0,
      updated_at: new Date().toISOString(),
    })
    .eq("uuid", record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", "kie")
    .eq("active_attempt_no", record.active_attempt_no || 1)
    .is("active_external_task_id", null)
    .select("*");
  if (error) throw error;
  const activated = data?.[0] as ImageGeneration | undefined;
  if (!activated) return undefined;
  await appendImageProviderAttemptEvent(
    activated.uuid,
    event({
      record: activated,
      provider: "kie",
      event: "image_fallback_created",
      status: "processing",
      source,
      trigger:
        activated.fallback_reason?.includes("outcome_unknown")
          ? "provider_outcome_unknown"
          : "primary_retries_exhausted",
      externalTaskId,
      outcome: "accepted",
    })
  ).catch((error) =>
    console.error(LOG_PREFIX, {
      event: "kie_attempt_event_append_failed",
      generationId: activated.uuid,
      error: truncate(error),
    })
  );
  return activated;
}

async function submitClaimedKieAttempt(
  record: ImageGeneration,
  source: TransitionSource
): Promise<ImageGeneration | undefined> {
  let callbackUrl: string | undefined;
  try {
    callbackUrl =
      record.provider === "grsai"
        ? buildImageFallbackCallbackUrl(
            record.uuid,
            record.active_attempt_no || 1
          )
        : process.env.KIE_WEBHOOK_URL?.trim()
          ? buildSignedKieImageWebhookUrl(process.env.KIE_WEBHOOK_URL.trim())
          : undefined;
  } catch (error) {
    await failImageGenerationAndRefundOnce({
      record,
      errorCode: "generation_failed_refunded",
      providerCode: "kie_callback_configuration_invalid",
      providerMessage: truncate(error),
      stage: "kie_create_configuration",
      provider: "kie",
      attemptNo: record.active_attempt_no || 1,
      fallbackExhausted: record.provider === "grsai",
    });
    return findImageGenerationByUuid(record.uuid);
  }

  if (!callbackUrl) {
    await failImageGenerationAndRefundOnce({
      record,
      errorCode: "generation_failed_refunded",
      providerCode: "kie_webhook_url_missing",
      providerMessage: "KIE callback URL is not configured",
      stage: "kie_create_configuration",
      provider: "kie",
      attemptNo: record.active_attempt_no || 1,
      fallbackExhausted: record.provider === "grsai",
    });
    return findImageGenerationByUuid(record.uuid);
  }

  const result = await createKieImageTask({
    params: requestParamsFromRecord(record),
    callbackUrl,
  });
  if (result.outcome === "accepted") {
    return activateKieAttempt(record, result.externalTaskId, source);
  }
  if (result.outcome === "unknown") {
    await appendImageProviderAttemptEvent(
      record.uuid,
      event({
        record,
        provider: "kie",
        event: "image_fallback_create_unknown",
        status: "unknown",
        source,
        trigger: "provider_outcome_unknown",
        outcome: "unknown",
        code: result.code,
        message: result.message,
      })
    ).catch(() => undefined);
    await updateImageGeneration(record.uuid, {
      provider_error_code: result.code,
      provider_error_message: truncate(result.message, 1000),
      provider_error_stage: "kie_create_outcome_unknown",
      provider_error_at: new Date().toISOString(),
    });
    return (await findImageGenerationByUuid(record.uuid)) || record;
  }

  const currentKieRetryCount = kieRetryCount(record.error_message);
  if (result.retryable && currentKieRetryCount < MAX_KIE_RETRIES) {
    const nextAttemptNo = (record.active_attempt_no || 1) + 1;
    const now = new Date().toISOString();
    const { data } = await getSupabaseClient()
      .from(getTableName("image_generations"))
      .update({
        active_attempt_no: nextAttemptNo,
        active_attempt_started_at: now,
        active_external_task_id: null,
        fallback_status: record.provider === "grsai" ? "starting" : record.fallback_status,
        fallback_started_at:
          record.provider === "grsai" ? now : record.fallback_started_at,
        error_message: `${KIE_RETRY_MARKER}${currentKieRetryCount + 1}] ${truncate(result.message, 240)}`,
        provider_error_code: result.code,
        provider_error_message: truncate(result.message, 1000),
        provider_error_stage: "kie_create_retry_claimed",
        provider_error_at: now,
        updated_at: now,
      })
      .eq("uuid", record.uuid)
      .eq("status", ImageGenerationStatus.Processing)
      .eq("actual_provider", "kie")
      .eq("active_attempt_no", record.active_attempt_no || 1)
      .is("active_external_task_id", null)
      .select("*");
    const retryClaim = data?.[0] as ImageGeneration | undefined;
    if (retryClaim) {
      await appendImageProviderAttemptEvent(
        retryClaim.uuid,
        event({
          record: retryClaim,
          provider: "kie",
          event: "image_retry_claimed",
          status: "starting",
          source,
          trigger: "provider_transient_failure",
          attemptNo: nextAttemptNo,
          code: result.code,
          message: result.message,
        })
      ).catch(() => undefined);
      return submitClaimedKieAttempt(retryClaim, source);
    }
  }

  await failImageGenerationAndRefundOnce({
    record,
    errorCode: "generation_failed_refunded",
    providerCode: result.code,
    providerMessage: result.message,
    stage: "kie_create_rejected",
    provider: "kie",
    attemptNo: record.active_attempt_no || 1,
    fallbackExhausted: record.provider === "grsai",
  });
  return findImageGenerationByUuid(record.uuid);
}

export async function startKieFallback(input: {
  record: ImageGeneration;
  failedExternalTaskId?: string;
  code: string;
  message: string;
  source: TransitionSource;
  allowEarly: boolean;
}) {
  if (!fallbackEnabled()) {
    await failImageGenerationAndRefundOnce({
      record: input.record,
      errorCode: "generation_failed_refunded",
      providerCode: input.code,
      providerMessage: input.message,
      stage: "grsai_fallback_disabled",
      provider: "grsai",
      attemptNo: input.record.active_attempt_no || 1,
      externalTaskId: input.failedExternalTaskId,
    });
    return findImageGenerationByUuid(input.record.uuid);
  }

  const params = requestParamsFromRecord(input.record);
  const fallbackModel = getKieFallbackModel(params);
  let lastError: unknown;
  for (let index = 0; index < FALLBACK_CLAIM_DELAYS_MS.length; index += 1) {
    if (FALLBACK_CLAIM_DELAYS_MS[index]) {
      await new Promise((resolve) =>
        setTimeout(resolve, FALLBACK_CLAIM_DELAYS_MS[index])
      );
    }
    const nextAttemptNo = (input.record.active_attempt_no || 1) + 1;
    try {
      const claimed = await claimImageProviderFallback({
        generationUuid: input.record.uuid,
        failedExternalTaskId: input.failedExternalTaskId,
        expectedAttemptNo: input.record.active_attempt_no || 1,
        expectedRetryCount: input.record.grsai_retry_count || 0,
        actualModel: fallbackModel,
        reason: `${input.source}:${input.code}:${truncate(input.message, 240)}`,
        allowEarly: input.allowEarly,
        event: event({
          record: {
            ...input.record,
            actual_provider: "kie",
            actual_model: fallbackModel,
            active_attempt_no: nextAttemptNo,
          },
          provider: "kie",
          event: "image_fallback_claimed",
          status: "starting",
          source: input.source,
          trigger: input.allowEarly
            ? input.code.includes("key") || input.code.includes("401") || input.code.includes("403")
              ? "provider_configuration_failure"
              : "provider_outcome_unknown"
            : "primary_retries_exhausted",
          attemptNo: nextAttemptNo,
          failedExternalTaskId: input.failedExternalTaskId,
          code: input.code,
          message: input.message,
        }),
      });
      if (claimed) return submitClaimedKieAttempt(claimed, input.source);
    } catch (error) {
      lastError = error;
    }

    const refreshed = await findImageGenerationByUuid(input.record.uuid);
    if (!refreshed) return undefined;
    if (
      refreshed.fallback_status === "starting" ||
      refreshed.fallback_status === "processing" ||
      refreshed.actual_provider === "kie"
    ) {
      return refreshed;
    }
    if (
      refreshed.active_attempt_no !== input.record.active_attempt_no ||
      (refreshed.active_external_task_id || undefined) !==
        (input.failedExternalTaskId || undefined)
    ) {
      return refreshed;
    }
  }

  console.error(LOG_PREFIX, {
    event: "fallback_claim_unresolved",
    generationId: input.record.uuid,
    error: truncate(lastError),
  });
  return findImageGenerationByUuid(input.record.uuid);
}

export async function handleKieFailure(input: {
  record: ImageGeneration;
  externalTaskId: string;
  status: Extract<ProviderTaskStatus, { status: "failed" }>;
  source: "polling" | "webhook";
}) {
  const kind = kieFailureKind(input.status.code, input.status.message);
  const retryCount = kieRetryCount(input.record.error_message);
  if (kind === "transient" && retryCount < MAX_KIE_RETRIES) {
    const nextAttemptNo = (input.record.active_attempt_no || 1) + 1;
    const now = new Date().toISOString();
    const { data, error } = await getSupabaseClient()
      .from(getTableName("image_generations"))
      .update({
        active_attempt_no: nextAttemptNo,
        active_attempt_started_at: now,
        active_external_task_id: null,
        fallback_status:
          input.record.provider === "grsai" ? "starting" : input.record.fallback_status,
        fallback_started_at:
          input.record.provider === "grsai" ? now : input.record.fallback_started_at,
        error_message: `${KIE_RETRY_MARKER}${retryCount + 1}] ${truncate(input.status.message, 240)}`,
        provider_error_code: truncate(input.status.code || kind, 255),
        provider_error_message: truncate(input.status.message, 1000),
        provider_error_stage: `kie_${input.source}_retry_claimed`,
        provider_error_at: now,
        updated_at: now,
      })
      .eq("uuid", input.record.uuid)
      .eq("status", ImageGenerationStatus.Processing)
      .eq("actual_provider", "kie")
      .eq("active_attempt_no", input.record.active_attempt_no || 1)
      .eq("active_external_task_id", input.externalTaskId)
      .select("*");
    if (error) throw error;
    const claimed = data?.[0] as ImageGeneration | undefined;
    if (claimed) {
      await appendImageProviderAttemptEvent(
        claimed.uuid,
        event({
          record: claimed,
          provider: "kie",
          event: "image_retry_claimed",
          status: "starting",
          source: input.source,
          trigger: "provider_transient_failure",
          attemptNo: nextAttemptNo,
          failedExternalTaskId: input.externalTaskId,
          code: String(input.status.code || kind),
          message: input.status.message,
        })
      ).catch(() => undefined);
      return submitClaimedKieAttempt(claimed, input.source);
    }
    return findImageGenerationByUuid(input.record.uuid);
  }

  const errorCode =
    kind === "policy"
      ? "generation_policy_refunded"
      : kind === "image_format"
        ? "generation_image_format_refunded"
        : kind === "transient"
          ? "generation_timeout_refunded"
          : "generation_failed_refunded";
  await failImageGenerationAndRefundOnce({
    record: input.record,
    errorCode,
    providerCode: input.status.code,
    providerMessage: input.status.message,
    stage: `kie_${input.source}_failed`,
    provider: "kie",
    attemptNo: input.record.active_attempt_no || 1,
    externalTaskId: input.externalTaskId,
    fallbackExhausted: input.record.provider === "grsai",
    event: event({
      record: input.record,
      provider: "kie",
      event: "image_fallback_failed",
      status: "failed",
      source: "finalizer",
      trigger: input.source === "webhook" ? "provider_webhook" : "provider_poll",
      externalTaskId: input.externalTaskId,
      code: String(input.status.code || kind),
      message: input.status.message,
    }),
  });
  return findImageGenerationByUuid(input.record.uuid);
}
