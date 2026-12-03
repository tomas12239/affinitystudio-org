import {
  appendImageProviderAttemptEvent,
  claimImageProviderPoll,
  findImageGenerationByUuid,
  ImageGenerationStatus,
} from "@/models/image-generation";
import { getSupabaseClient, getTableName } from "@/models/db";
import {
  createGrsaiImageTask,
  createKieImageTask,
  queryGrsaiImageTask,
  queryKieImageTask,
  type ProviderCreateResult,
  type ProviderTaskStatus,
} from "@/lib/image-provider-adapters";
import {
  createReplicateImageTask,
  queryReplicateImageTask,
} from "@/lib/image-providers/replicate-image";
import {
  createEvolinkZImageTask,
  queryEvolinkImageTask,
} from "@/lib/image-providers/evolink-image";
import {
  createCloudflareFluxSchnellImage,
  type CloudflareSchnellCreateResult,
} from "@/lib/image-providers/cloudflare-flux-schnell";
import {
  createRunwareZImageTask,
  queryRunwareZImageTask,
} from "@/lib/image-providers/runware-z-image";
import {
  createFalZImageTask,
  queryFalZImageTask,
} from "@/lib/image-providers/fal-z-image";
import {
  createSirayZImageTask,
  querySirayZImageTask,
} from "@/lib/image-providers/siray-z-image";
import {
  REPLICATE_SDXL_LIGHTNING_MODEL,
  routePlanFromRequestParams,
  type ImageRoutePlan,
  type RoutedImageProvider,
} from "@/lib/image-generation-routing";
import { createRoutedImageCallbackToken } from "@/lib/image-fallback-callback-signing";
import {
  downloadValidateAndStoreGeneratedImage,
  validateAndStoreGeneratedImageDataUrl,
} from "@/lib/image-generation-assets";
import {
  failImageGenerationAndRefundOnce,
  reconcileImageGenerationRefund,
} from "@/lib/image-generation-finalizer";
import type {
  ImageGeneration,
  ImageProviderAttemptEvent,
} from "@/types/image-generation";

const NORMAL_POLL_INTERVAL_MS = 3_000;
const POLL_LEASE_MS = 120_000;
const MAX_POLL_BACKOFF_MS = 60_000;
const CREATE_OUTCOME_UNKNOWN_TIMEOUT_MS = 2 * 60_000;
const PRIMARY_CREATE_MAX_ATTEMPTS = 3;
const FREE_TEXT_TARGET_MAX_ATTEMPTS = 3;
const SAME_TASK_REQUERY_LIMIT = 2;
const LOG_PREFIX = "[ImageRouter]";
const PROVIDER_TIMEOUT_MS: Record<RoutedImageProvider, number> = {
  cloudflare: 60_000,
  replicate: 10 * 60_000,
  grsai: 80_000,
  evolink: 5 * 60_000,
  siray: 5 * 60_000,
  runware: 5 * 60_000,
  fal: 5 * 60_000,
  kie: 10 * 60_000,
};

type TransitionSource = "submission" | "polling" | "webhook";
type FailureKind = "policy" | "invalid_input" | "technical";
type SameTaskRequeryReason = "task_missing" | "missing_result_url";

function truncate(value: unknown, length = 1000) {
  const text = value instanceof Error ? value.message : String(value || "");
  return text.slice(0, length);
}

function normalizedLogErrorCode(value: unknown) {
  const normalized = truncate(value, 255)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 100);
  return normalized || "provider_error";
}

function currentProvider(record: ImageGeneration): RoutedImageProvider {
  return (record.actual_provider || record.provider || "kie") as RoutedImageProvider;
}

function requestParams(record: ImageGeneration) {
  if (!record.request_params) throw new Error("image_request_params_missing");
  return record.request_params;
}

function routePlan(record: ImageGeneration) {
  const plan = routePlanFromRequestParams(requestParams(record));
  if (!plan) throw new Error("image_route_plan_missing");
  return plan;
}

function currentModel(record: ImageGeneration) {
  return record.actual_model || routePlan(record).primary.model;
}

function routeTargets(plan: ImageRoutePlan) {
  return [
    plan.primary,
    ...(plan.fallback ? [plan.fallback] : []),
    ...(plan.finalFallback ? [plan.finalFallback] : []),
    ...(plan.ultimateFallback ? [plan.ultimateFallback] : []),
  ];
}

function routeTargetIndex(
  plan: ImageRoutePlan,
  provider: RoutedImageProvider,
  model: string,
) {
  return routeTargets(plan).findIndex(
    (target) => target.provider === provider && target.model === model,
  );
}

function isFallbackTarget(
  plan: ImageRoutePlan,
  provider: RoutedImageProvider,
  model: string,
) {
  return routeTargetIndex(plan, provider, model) > 0;
}

function isCurrentFallback(record: ImageGeneration) {
  return isFallbackTarget(routePlan(record), currentProvider(record), currentModel(record));
}

function isCurrentPrimary(record: ImageGeneration) {
  return (
    routeTargetIndex(routePlan(record), currentProvider(record), currentModel(record)) ===
    0
  );
}

function isFreeTextRoute(record: ImageGeneration) {
  const plan = routePlan(record);
  return (
    plan.key === "free_t2i_standard" || plan.key === "free_t2i_complex"
  );
}

function currentRouteStageIndex(record: ImageGeneration) {
  return routeTargetIndex(
    routePlan(record),
    currentProvider(record),
    currentModel(record),
  );
}

function isCurrentFinalTarget(record: ImageGeneration) {
  const plan = routePlan(record);
  const targets = routeTargets(plan);
  return currentRouteStageIndex(record) === targets.length - 1;
}

function nextRouteTarget(record: ImageGeneration) {
  const plan = routePlan(record);
  const index = currentRouteStageIndex(record);
  return index >= 0 ? routeTargets(plan)[index + 1] : undefined;
}

function currentRouteStageAttemptNo(record: ImageGeneration) {
  const stageIndex = currentRouteStageIndex(record);
  const details = record.provider_error_details;
  const storedStageIndex = Number(details?.routeStageIndex);
  const storedAttemptNo = Number(details?.routeStageAttemptNo);
  if (
    storedStageIndex === stageIndex &&
    Number.isInteger(storedAttemptNo) &&
    storedAttemptNo >= 1
  ) {
    return storedAttemptNo;
  }
  const attemptNumbers = new Set(
    (record.provider_attempts || [])
      .filter(
        (attempt) =>
          attempt.provider === currentProvider(record) &&
          attempt.model === currentModel(record),
      )
      .map((attempt) => attempt.attemptNo),
  );
  if (!attemptNumbers.has(record.active_attempt_no || 1)) {
    attemptNumbers.add(record.active_attempt_no || 1);
  }
  return Math.max(1, attemptNumbers.size);
}

function isRetryableSdxlSafetyFalsePositive(message: unknown) {
  return /nsfw content detected|safety checker.*(?:flagged|detected)/i.test(
    String(message || ""),
  );
}

function canRetryFreeTextTargetFailure(
  record: ImageGeneration,
  kind: FailureKind,
  message: unknown,
) {
  if (!isFreeTextRoute(record)) return false;
  if (currentRouteStageAttemptNo(record) >= FREE_TEXT_TARGET_MAX_ATTEMPTS) {
    return false;
  }
  return (
    kind === "technical" ||
    (kind === "policy" &&
      isCurrentPrimary(record) &&
      currentModel(record) === REPLICATE_SDXL_LIGHTNING_MODEL &&
      isRetryableSdxlSafetyFalsePositive(message))
  );
}

function nowIso(offsetMs = 0) {
  return new Date(Date.now() + offsetMs).toISOString();
}

function ageMs(value?: string) {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? Date.now() - time : 0;
}

function publicWebhookBaseUrl() {
  const value =
    process.env.IMAGE_GENERATION_WEBHOOK_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_WEB_URL?.trim() ||
    process.env.NEXT_PUBLIC_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!value) return undefined;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" ? parsed.origin : undefined;
  } catch {
    return undefined;
  }
}

function callbackUrl(input: {
  provider: RoutedImageProvider;
  generationId: string;
  attemptNo: number;
}) {
  const baseUrl = publicWebhookBaseUrl();
  if (
    !baseUrl ||
    input.provider === "grsai" ||
    input.provider === "cloudflare" ||
    input.provider === "siray"
  ) {
    return undefined;
  }
  if (input.provider === "replicate") {
    const url = new URL("/api/webhooks/replicate/image", baseUrl);
    url.searchParams.set("generation_id", input.generationId);
    url.searchParams.set("attempt_no", String(input.attemptNo));
    return url.toString();
  }
  try {
    const token = createRoutedImageCallbackToken(
      input.provider,
      input.generationId,
      input.attemptNo,
    );
    return new URL(
      `/api/webhooks/${input.provider}/routed-image/${encodeURIComponent(
        input.generationId,
      )}/${input.attemptNo}/${token}`,
      baseUrl,
    ).toString();
  } catch {
    return undefined;
  }
}

function event(input: {
  record: ImageGeneration;
  provider: RoutedImageProvider;
  model: string;
  event: string;
  status: ImageProviderAttemptEvent["status"];
  source: ImageProviderAttemptEvent["source"];
  trigger: ImageProviderAttemptEvent["trigger"];
  outcome?: ImageProviderAttemptEvent["outcome"];
  externalTaskId?: string;
  failedExternalTaskId?: string;
  code?: unknown;
  message?: unknown;
}): ImageProviderAttemptEvent {
  const plan = routePlan(input.record);
  const role =
    isFallbackTarget(plan, input.provider, input.model)
      ? "fallback"
      : (input.record.active_attempt_no || 1) > 1
        ? "retry"
        : "primary";
  return {
    attemptNo: input.record.active_attempt_no || 1,
    role,
    provider: input.provider,
    model: input.model,
    event: input.event,
    status: input.status,
    source: input.source,
    trigger: input.trigger,
    outcome: input.outcome,
    externalTaskId: input.externalTaskId,
    failedExternalTaskId: input.failedExternalTaskId,
    errorCode: input.code === undefined ? undefined : truncate(input.code, 255),
    errorMessage:
      input.message === undefined ? undefined : truncate(input.message, 500),
    occurredAt: nowIso(),
  };
}

function failureKind(code: unknown, message: unknown): FailureKind {
  const normalized = `${String(code || "")} ${String(message || "")}`.toLowerCase();
  if (
    /policy|content.?filter|content.?moderation|safety|nsfw|prohibited|blocked|sensitive|审核|违规/.test(
      normalized,
    )
  ) {
    return "policy";
  }
  if (
    /invalid.?input|invalid.?image|image.?format|unsupported|bad.?request|prompt.?too.?long|dimension|resolution|format is incorrect|参数|格式/.test(
      normalized,
    )
  ) {
    return "invalid_input";
  }
  return "technical";
}

function failureClientCode(kind: FailureKind) {
  if (kind === "policy") return "generation_policy_refunded";
  if (kind === "invalid_input") return "generation_image_format_refunded";
  return "generation_failed_refunded";
}

function sameTaskRequeryReason(
  status: ProviderTaskStatus,
): SameTaskRequeryReason | undefined {
  if (status.status !== "failed") return undefined;
  const code = String(status.code || "").toLowerCase();
  if (code === "task_missing") return "task_missing";
  if (code === "missing_result_url") return "missing_result_url";
  return undefined;
}

function isTaskMissingQueryError(error: unknown) {
  return /_query_http_404\b/i.test(truncate(error, 240));
}

function sameTaskRequeryCount(
  record: ImageGeneration,
  reason: SameTaskRequeryReason,
) {
  return record.provider_error_code === `provider_status_${reason}`
    ? record.provider_poll_failures || 0
    : 0;
}

async function createProviderTask(input: {
  record: ImageGeneration;
  provider: RoutedImageProvider;
  model: string;
}): Promise<ProviderCreateResult | CloudflareSchnellCreateResult> {
  const params = requestParams(input.record);
  const webhookUrl = callbackUrl({
    provider: input.provider,
    generationId: input.record.uuid,
    attemptNo: input.record.active_attempt_no || 1,
  });
  if (input.provider === "replicate") {
    return createReplicateImageTask({ model: input.model, params, webhookUrl });
  }
  if (input.provider === "cloudflare") {
    return createCloudflareFluxSchnellImage({ params });
  }
  if (input.provider === "evolink") {
    return createEvolinkZImageTask({ params, callbackUrl: webhookUrl });
  }
  if (input.provider === "runware") {
    return createRunwareZImageTask({ params, callbackUrl: webhookUrl });
  }
  if (input.provider === "siray") {
    return createSirayZImageTask({ params });
  }
  if (input.provider === "fal") {
    return createFalZImageTask({ params, callbackUrl: webhookUrl });
  }
  if (input.provider === "grsai") return createGrsaiImageTask(params);
  if (!webhookUrl) {
    return {
      outcome: "rejected",
      retryable: false,
      code: "kie_routed_webhook_unavailable",
      message: "KIE routed callback URL is not configured",
    };
  }
  return createKieImageTask({
    params,
    callbackUrl: webhookUrl,
  });
}

async function queryProviderTask(
  provider: RoutedImageProvider,
  externalTaskId: string,
  model: string,
) {
  if (provider === "cloudflare") {
    throw new Error("cloudflare_sync_query_not_supported");
  }
  if (provider === "replicate") return queryReplicateImageTask(externalTaskId);
  if (provider === "evolink") return queryEvolinkImageTask(externalTaskId);
  if (provider === "runware") return queryRunwareZImageTask(externalTaskId);
  if (provider === "siray") return querySirayZImageTask(externalTaskId);
  if (provider === "fal") {
    return queryFalZImageTask({ requestId: externalTaskId, model });
  }
  if (provider === "grsai") return queryGrsaiImageTask(externalTaskId);
  return queryKieImageTask(externalTaskId);
}

function providerTaskField(provider: RoutedImageProvider, taskId: string) {
  if (provider === "replicate") return { replicate_prediction_id: taskId };
  if (provider === "grsai") return { grsai_task_id: taskId };
  if (provider === "runware") return { runware_task_id: taskId };
  if (provider === "siray") return { siray_task_id: taskId };
  if (provider === "fal") return { fal_request_id: taskId };
  if (provider === "kie") return { kie_task_id: taskId };
  return {};
}

async function activateTask(input: {
  record: ImageGeneration;
  provider: RoutedImageProvider;
  model: string;
  externalTaskId: string;
  source: TransitionSource;
}) {
  const plan = routePlan(input.record);
  const isFallback = isFallbackTarget(plan, input.provider, input.model);
  const routeStageIndex = routeTargetIndex(plan, input.provider, input.model);
  const routeStageAttemptNo = currentRouteStageAttemptNo(input.record);
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      ...providerTaskField(input.provider, input.externalTaskId),
      active_external_task_id: input.externalTaskId,
      actual_provider: input.provider,
      actual_model: input.model,
      provider_last_state: "processing",
      provider_next_poll_at: null,
      provider_poll_failures: 0,
      provider_error_details: {
        ...(input.record.provider_error_details || {}),
        routeStageIndex,
        routeStageAttemptNo,
      },
      ...(isFallback ? { fallback_status: "processing" } : {}),
      updated_at: nowIso(),
    })
    .eq("uuid", input.record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", input.provider)
    .eq("active_attempt_no", input.record.active_attempt_no || 1)
    .is("active_external_task_id", null)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  const activated = data as ImageGeneration | null;
  if (!activated) {
    console.info(LOG_PREFIX, {
      event: "provider_task_activation_skipped",
      generationId: input.record.uuid,
      provider: input.provider,
      attemptNo: input.record.active_attempt_no || 1,
      reason: "stale_or_duplicate",
    });
    return findImageGenerationByUuid(input.record.uuid);
  }
  console.info(LOG_PREFIX, {
    event: "provider_task_created",
    generationId: activated.uuid,
    provider: input.provider,
    model: input.model,
    attemptNo: activated.active_attempt_no || 1,
    externalTaskId: input.externalTaskId,
    source: input.source,
    fallback: isFallback,
    routeStageIndex,
    routeStageAttemptNo,
  });
  await appendImageProviderAttemptEvent(
    activated.uuid,
    event({
      record: activated,
      provider: input.provider,
      model: input.model,
      event: "image_attempt_created",
      status: "processing",
      source: input.source,
      trigger: isFallback
        ? "primary_retries_exhausted"
        : (activated.active_attempt_no || 1) > 1
          ? "provider_transient_failure"
          : "user_request",
      outcome: "accepted",
      externalTaskId: input.externalTaskId,
    }),
  ).catch(() => undefined);
  return activated;
}

async function failFinal(input: {
  record: ImageGeneration;
  provider: RoutedImageProvider;
  externalTaskId?: string;
  code: unknown;
  message: string;
  stage: string;
  kind?: FailureKind;
}) {
  const kind = input.kind || failureKind(input.code, input.message);
  console.warn(LOG_PREFIX, {
    event: "generation_final_failure",
    generationId: input.record.uuid,
    userUuid: input.record.user_uuid,
    provider: input.provider,
    attemptNo: input.record.active_attempt_no || 1,
    stage: input.stage,
    failureKind: kind,
    errorCode: normalizedLogErrorCode(input.code),
  });
  await failImageGenerationAndRefundOnce({
    record: input.record,
    errorCode: failureClientCode(kind),
    providerCode: input.code,
    providerMessage: input.message,
    stage: input.stage,
    provider: input.provider,
    attemptNo: input.record.active_attempt_no || 1,
    externalTaskId: input.externalTaskId,
    fallbackExhausted: isCurrentFinalTarget(input.record),
    event: event({
      record: input.record,
      provider: input.provider,
      model: input.record.actual_model || routePlan(input.record).primary.model,
      event: "image_generation_final_failed",
      status: "failed",
      source: "finalizer",
      trigger: input.externalTaskId ? "provider_poll" : "provider_transient_failure",
      outcome: "rejected",
      externalTaskId: input.externalTaskId,
      code: input.code,
      message: input.message,
    }),
  });
  return (await findImageGenerationByUuid(input.record.uuid)) || input.record;
}

async function claimCreateRetry(input: {
  record: ImageGeneration;
  provider: RoutedImageProvider;
  model: string;
  result: Extract<ProviderCreateResult, { outcome: "rejected" }>;
  source: TransitionSource;
}) {
  const nextAttemptNo = (input.record.active_attempt_no || 1) + 1;
  const nextRouteStageAttemptNo = currentRouteStageAttemptNo(input.record) + 1;
  const routeStageIndex = currentRouteStageIndex(input.record);
  const now = nowIso();
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      active_attempt_no: nextAttemptNo,
      active_attempt_started_at: now,
      provider_last_state: "retry_starting",
      provider_next_poll_at: null,
      provider_error_code: truncate(input.result.code, 255),
      provider_error_message: truncate(input.result.message),
      provider_error_stage: `${input.provider}_create_retry`,
      provider_error_at: now,
      provider_error_details: {
        ...(input.record.provider_error_details || {}),
        routeStageIndex,
        routeStageAttemptNo: nextRouteStageAttemptNo,
      },
      updated_at: now,
    })
    .eq("uuid", input.record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", input.provider)
    .eq("active_attempt_no", input.record.active_attempt_no || 1)
    .is("active_external_task_id", null)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  const claimed = data as ImageGeneration | null;
  if (!claimed) return undefined;
  console.warn(LOG_PREFIX, {
    event: "provider_create_retry_claimed",
    generationId: claimed.uuid,
    provider: input.provider,
    model: input.model,
    attemptNo: claimed.active_attempt_no || nextAttemptNo,
    providerCode: truncate(input.result.code, 255),
    routeStageIndex,
    routeStageAttemptNo: nextRouteStageAttemptNo,
    retryScope: isCurrentFallback(claimed) ? "fallback" : "primary",
    maxCreateAttemptsForCurrentProvider: isFreeTextRoute(claimed)
      ? FREE_TEXT_TARGET_MAX_ATTEMPTS
      : isCurrentFallback(claimed)
        ? 2
        : PRIMARY_CREATE_MAX_ATTEMPTS,
    retriesRemaining: Math.max(
      0,
      (isFreeTextRoute(claimed)
        ? FREE_TEXT_TARGET_MAX_ATTEMPTS
        : isCurrentFallback(claimed)
          ? 2
          : PRIMARY_CREATE_MAX_ATTEMPTS) - nextRouteStageAttemptNo,
    ),
  });
  await appendImageProviderAttemptEvent(claimed.uuid, {
    ...event({
      record: claimed,
      provider: input.provider,
      model: input.model,
      event: "image_create_retry_starting",
      status: "starting",
      source: input.source,
      trigger: "provider_transient_failure",
      code: input.result.code,
      message: input.result.message,
    }),
    role: isCurrentFallback(claimed) ? "fallback" : "retry",
  }).catch(() => undefined);
  return claimed;
}

async function claimActiveFreeTextTargetRetry(input: {
  record: ImageGeneration;
  externalTaskId: string;
  code: unknown;
  message: string;
  kind: FailureKind;
  source: "polling" | "webhook";
}) {
  const currentAttemptNo = input.record.active_attempt_no || 1;
  const nextAttemptNo = currentAttemptNo + 1;
  const routeStageIndex = currentRouteStageIndex(input.record);
  const nextRouteStageAttemptNo = currentRouteStageAttemptNo(input.record) + 1;
  const provider = currentProvider(input.record);
  const now = nowIso();
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      ...(provider === "replicate" ? { replicate_prediction_id: null } : {}),
      active_external_task_id: null,
      active_attempt_no: nextAttemptNo,
      active_attempt_started_at: now,
      provider_last_state: "retry_starting",
      provider_next_poll_at: null,
      provider_poll_failures: 0,
      provider_error_code: truncate(input.code, 255),
      provider_error_message: truncate(input.message),
      provider_error_stage: `${provider}_${input.source}_free_text_target_retry`,
      provider_error_at: now,
      provider_error_details: {
        ...(input.record.provider_error_details || {}),
        routeStageIndex,
        routeStageAttemptNo: nextRouteStageAttemptNo,
      },
      updated_at: now,
    })
    .eq("uuid", input.record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", provider)
    .eq("actual_model", currentModel(input.record))
    .eq("active_attempt_no", currentAttemptNo)
    .eq("active_external_task_id", input.externalTaskId)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  const claimed = data as ImageGeneration | null;
  if (!claimed) return undefined;

  const retryReason =
    input.kind === "policy" ? "safety_false_positive" : "technical_failure";
  console.warn(LOG_PREFIX, {
    event: "free_text_target_retry_claimed",
    generationId: claimed.uuid,
    provider,
    model: currentModel(claimed),
    failedExternalTaskId: input.externalTaskId,
    attemptNo: nextAttemptNo,
    routeStageIndex,
    routeStageAttemptNo: nextRouteStageAttemptNo,
    maxAttempts: FREE_TEXT_TARGET_MAX_ATTEMPTS,
    retriesRemaining: Math.max(
      0,
      FREE_TEXT_TARGET_MAX_ATTEMPTS - nextRouteStageAttemptNo,
    ),
    retryReason,
  });
  await appendImageProviderAttemptEvent(claimed.uuid, {
    ...event({
      record: claimed,
      provider,
      model: currentModel(claimed),
      event: "image_free_text_target_retry_starting",
      status: "starting",
      source: input.source,
      trigger: "provider_transient_failure",
      outcome: "rejected",
      failedExternalTaskId: input.externalTaskId,
      code: input.code,
      message: input.message,
    }),
    role: "retry",
    metadata: {
      retryReason,
      routeStageIndex,
      routeStageAttemptNo: nextRouteStageAttemptNo,
      maxAttempts: FREE_TEXT_TARGET_MAX_ATTEMPTS,
    },
  }).catch(() => undefined);
  return claimed;
}

async function claimNextRouteStage(input: {
  record: ImageGeneration;
  failedExternalTaskId?: string;
  code: unknown;
  message: string;
  source: TransitionSource;
}) {
  const plan = routePlan(input.record);
  const provider = currentProvider(input.record);
  const model = currentModel(input.record);
  const currentStageIndex = routeTargetIndex(plan, provider, model);
  const target = nextRouteTarget(input.record);
  if (currentStageIndex < 0 || !target) return undefined;
  const nextStageIndex = currentStageIndex + 1;
  const nextAttemptNo = (input.record.active_attempt_no || 1) + 1;
  const now = nowIso();
  let query = getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      actual_provider: target.provider,
      actual_model: target.model,
      active_external_task_id: null,
      ...(target.provider === "replicate"
        ? { replicate_prediction_id: null }
        : {}),
      active_attempt_no: nextAttemptNo,
      active_attempt_started_at: now,
      fallback_status: "starting",
      fallback_started_at: now,
      fallback_reason: `${truncate(input.code, 120)}:${truncate(input.message, 240)}`,
      provider_last_state: "fallback_starting",
      provider_next_poll_at: null,
      provider_poll_failures: 0,
      provider_error_code: truncate(input.code, 255),
      provider_error_message: truncate(input.message),
      provider_error_stage: `${provider}_${input.source}_fallback`,
      provider_error_at: now,
      provider_error_details: {
        ...(input.record.provider_error_details || {}),
        routeStageIndex: nextStageIndex,
        routeStageAttemptNo: 1,
        previousProvider: provider,
        previousModel: model,
      },
      updated_at: now,
    })
    .eq("uuid", input.record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", provider)
    .eq("actual_model", model)
    .eq("active_attempt_no", input.record.active_attempt_no || 1);
  query = input.failedExternalTaskId
    ? query.eq("active_external_task_id", input.failedExternalTaskId)
    : query.is("active_external_task_id", null);
  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw error;
  const claimed = data as ImageGeneration | null;
  if (!claimed) return undefined;
  console.warn(LOG_PREFIX, {
    event: "provider_fallback_claimed",
    generationId: claimed.uuid,
    fromProvider: provider,
    fromModel: model,
    toProvider: target.provider,
    toModel: target.model,
    fromRouteStageIndex: currentStageIndex,
    toRouteStageIndex: nextStageIndex,
    attemptNo: claimed.active_attempt_no || nextAttemptNo,
    source: input.source,
    providerCode: truncate(input.code, 255),
  });
  await appendImageProviderAttemptEvent(
    claimed.uuid,
    event({
      record: claimed,
      provider: target.provider,
      model: target.model,
      event: "image_fallback_starting",
      status: "starting",
      source: input.source,
      trigger: "primary_retries_exhausted",
      failedExternalTaskId: input.failedExternalTaskId,
      code: input.code,
      message: input.message,
    }),
  ).catch(() => undefined);
  return claimed;
}

async function fallbackOrFail(input: {
  record: ImageGeneration;
  externalTaskId?: string;
  code: unknown;
  message: string;
  source: TransitionSource;
}) {
  const provider = currentProvider(input.record);
  const model = currentModel(input.record);
  const kind = failureKind(input.code, input.message);
  const exhaustedSdxlSafetyFalsePositive =
    kind === "policy" &&
    isFreeTextRoute(input.record) &&
    isCurrentPrimary(input.record) &&
    currentModel(input.record) === REPLICATE_SDXL_LIGHTNING_MODEL &&
    currentRouteStageAttemptNo(input.record) >= FREE_TEXT_TARGET_MAX_ATTEMPTS &&
    isRetryableSdxlSafetyFalsePositive(input.message);
  if (kind !== "technical" && !exhaustedSdxlSafetyFalsePositive) {
    console.warn(LOG_PREFIX, {
      event: "provider_fallback_not_allowed",
      generationId: input.record.uuid,
      provider,
      attemptNo: input.record.active_attempt_no || 1,
      failureKind: kind,
      reason: "non_technical_failure",
    });
    return failFinal({
      record: input.record,
      provider,
      externalTaskId: input.externalTaskId,
      code: input.code,
      message: input.message,
      stage: `${provider}_${input.source}_deterministic_failure`,
      kind,
    });
  }
  if (exhaustedSdxlSafetyFalsePositive) {
    console.warn(LOG_PREFIX, {
      event: "sdxl_safety_false_positive_fallback_allowed",
      generationId: input.record.uuid,
      provider,
      model,
      attemptNo: input.record.active_attempt_no || 1,
      maxAttempts: FREE_TEXT_TARGET_MAX_ATTEMPTS,
      action: "fallback_to_configured_provider",
    });
  }
  const claimed = await claimNextRouteStage({
    record: input.record,
    failedExternalTaskId: input.externalTaskId,
    code: input.code,
    message: input.message,
    source: input.source,
  });
  if (claimed) return submitAttempt(claimed, input.source, true);
  const latest = (await findImageGenerationByUuid(input.record.uuid)) || input.record;
  if (
    latest.status !== ImageGenerationStatus.Processing ||
    currentProvider(latest) !== provider ||
    currentModel(latest) !== model
  ) {
    return latest;
  }
  return failFinal({
    record: latest,
    provider,
    externalTaskId: input.externalTaskId,
    code: input.code,
    message: input.message,
    stage: `${provider}_${input.source}_${kind}_failure`,
    kind,
  });
}

async function submitAttempt(
  record: ImageGeneration,
  source: TransitionSource,
  allowCreateRetry: boolean,
): Promise<ImageGeneration> {
  const provider = currentProvider(record);
  const model = record.actual_model || routePlan(record).primary.model;
  console.info(LOG_PREFIX, {
    event: "provider_create_started",
    generationId: record.uuid,
    userUuid: record.user_uuid,
    provider,
    model,
    attemptNo: record.active_attempt_no || 1,
    source,
    retryAllowed: allowCreateRetry,
  });
  const result = await createProviderTask({ record, provider, model });
  if (result.outcome === "succeeded") {
    const externalTaskId = `cloudflare-sync:${record.uuid}:${record.active_attempt_no || 1}`;
    const activated = await activateTask({
      record,
      provider,
      model,
      externalTaskId,
      source,
    });
    if (
      !activated ||
      activated.status !== ImageGenerationStatus.Processing ||
      activated.active_external_task_id !== externalTaskId
    ) {
      return activated || record;
    }
    console.info(LOG_PREFIX, {
      event: "provider_terminal_status_received",
      generationId: activated.uuid,
      userUuid: activated.user_uuid,
      provider,
      attemptNo: activated.active_attempt_no || 1,
      externalTaskId,
      status: "succeeded",
      source,
      synchronous: true,
      providerRequestId: result.providerRequestId,
    });
    return finalizeResult({
      record: activated,
      externalTaskId,
      result: {
        kind: "data_url",
        dataUrl: result.imageDataUrl,
        providerRequestId: result.providerRequestId,
        costTime: result.costTime,
      },
      source,
    });
  }
  if (result.outcome === "accepted") {
    return (await activateTask({
      record,
      provider,
      model,
      externalTaskId: result.externalTaskId,
      source,
    })) || record;
  }

  if (result.outcome === "unknown") {
    console.warn(LOG_PREFIX, {
      event: "provider_create_outcome_unknown",
      generationId: record.uuid,
      userUuid: record.user_uuid,
      provider,
      model,
      attemptNo: record.active_attempt_no || 1,
      errorCode: normalizedLogErrorCode(result.code),
      action: "poll_same_provider",
    });
    await getSupabaseClient()
      .from(getTableName("image_generations"))
      .update({
        provider_last_state: "create_outcome_unknown",
        provider_next_poll_at: nowIso(NORMAL_POLL_INTERVAL_MS),
        provider_error_code: result.code,
        provider_error_message: truncate(result.message),
        provider_error_stage: `${provider}_create_outcome_unknown`,
        provider_error_at: nowIso(),
        updated_at: nowIso(),
      })
      .eq("uuid", record.uuid)
      .eq("status", ImageGenerationStatus.Processing)
      .eq("actual_provider", provider)
      .eq("active_attempt_no", record.active_attempt_no || 1)
      .is("active_external_task_id", null);
    await appendImageProviderAttemptEvent(
      record.uuid,
      event({
        record,
        provider,
        model,
        event: "image_create_outcome_unknown",
        status: "unknown",
        source,
        trigger: "provider_outcome_unknown",
        outcome: "unknown",
        code: result.code,
        message: result.message,
      }),
    ).catch(() => undefined);
    return (await findImageGenerationByUuid(record.uuid)) || record;
  }

  await appendImageProviderAttemptEvent(
    record.uuid,
    event({
      record,
      provider,
      model,
      event: "image_create_rejected",
      status: "failed",
      source,
      trigger: "provider_transient_failure",
      outcome: "rejected",
      code: result.code,
      message: result.message,
    }),
  ).catch(() => undefined);

  const retryFreeTextSdxlSafetyFalsePositive =
    isFreeTextRoute(record) &&
    isCurrentPrimary(record) &&
    currentModel(record) === REPLICATE_SDXL_LIGHTNING_MODEL &&
    currentRouteStageAttemptNo(record) < FREE_TEXT_TARGET_MAX_ATTEMPTS &&
    isRetryableSdxlSafetyFalsePositive(result.message);
  const retryFreeTextCreate =
    isFreeTextRoute(record) &&
    result.retryable &&
    currentRouteStageAttemptNo(record) < FREE_TEXT_TARGET_MAX_ATTEMPTS;
  const retryPrimaryCreate =
    !isFreeTextRoute(record) &&
    isCurrentPrimary(record) &&
    result.retryable &&
    (record.active_attempt_no || 1) < PRIMARY_CREATE_MAX_ATTEMPTS;
  const retryFallbackCreate =
    !isFreeTextRoute(record) &&
    isCurrentFallback(record) &&
    result.retryable &&
    allowCreateRetry;
  const shouldRetryCreate =
    retryFreeTextSdxlSafetyFalsePositive ||
    retryFreeTextCreate ||
    retryPrimaryCreate ||
    retryFallbackCreate;
  const cloudflareQuotaExhausted =
    provider === "cloudflare" &&
    result.code === "cloudflare_quota_exhausted_3036";
  const nextAction = cloudflareQuotaExhausted
    ? "fallback_immediately_to_replicate_flux"
    : !shouldRetryCreate
      ? "fallback_or_fail"
      : retryFreeTextSdxlSafetyFalsePositive
        ? "retry_free_text_sdxl_safety_up_to_two_times"
        : retryFreeTextCreate
          ? "retry_free_text_current_provider_up_to_two_times"
          : retryPrimaryCreate
            ? "retry_primary_provider_up_to_two_times"
            : "retry_fallback_provider_once";

  console.warn(LOG_PREFIX, {
    event: "provider_create_rejected",
    generationId: record.uuid,
    userUuid: record.user_uuid,
    provider,
    model,
    attemptNo: record.active_attempt_no || 1,
    errorCode: normalizedLogErrorCode(result.code),
    retryable: result.retryable,
    routeStageIndex: currentRouteStageIndex(record),
    routeStageAttemptNo: currentRouteStageAttemptNo(record),
    nextAction,
  });

  if (shouldRetryCreate) {
    const claimed = await claimCreateRetry({ record, provider, model, result, source });
    if (claimed) {
      return submitAttempt(
        claimed,
        source,
        retryFallbackCreate && !isFreeTextRoute(claimed)
          ? false
          : allowCreateRetry,
      );
    }
    return (await findImageGenerationByUuid(record.uuid)) || record;
  }
  return fallbackOrFail({
    record,
    code: result.code,
    message: result.message,
    source,
  });
}

export async function startRoutedImageGeneration(record: ImageGeneration) {
  if (record.request_params?.hubModel) return (await import("@/lib/image-hub")).syncImageHub(record);
  return submitAttempt(record, "submission", true);
}

async function updatePoll(input: {
  record: ImageGeneration;
  externalTaskId: string;
  state: string;
  failed: boolean;
  error?: unknown;
  requeryReason?: SameTaskRequeryReason;
  failureCountBase?: number;
}) {
  const failures = input.failed
    ? (input.failureCountBase ?? input.record.provider_poll_failures ?? 0) + 1
    : 0;
  const delay = input.failed
    ? Math.min(
        NORMAL_POLL_INTERVAL_MS * 2 ** Math.min(failures, 5),
        MAX_POLL_BACKOFF_MS,
      )
    : NORMAL_POLL_INTERVAL_MS;
  if (input.failed) {
    console.warn(LOG_PREFIX, {
      event: input.requeryReason
        ? "provider_status_requery_scheduled"
        : "provider_query_failed",
      generationId: input.record.uuid,
      userUuid: input.record.user_uuid,
      provider: currentProvider(input.record),
      attemptNo: input.record.active_attempt_no || 1,
      externalTaskId: input.externalTaskId,
      consecutiveFailures: failures,
      retryInMs: delay,
      requeryReason: input.requeryReason,
      action: "retry_same_task_query_only",
      errorCode: normalizedLogErrorCode(input.error),
    });
  }
  await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      provider_last_state: input.state,
      provider_poll_failures: failures,
      provider_next_poll_at: nowIso(delay),
      ...(input.error
        ? {
            provider_error_code: input.requeryReason
              ? `provider_status_${input.requeryReason}`
              : "provider_poll_failed",
            provider_error_message: truncate(input.error),
            provider_error_stage: `${currentProvider(input.record)}_polling`,
            provider_error_at: nowIso(),
          }
        : {}),
      updated_at: nowIso(),
    })
    .eq("uuid", input.record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", currentProvider(input.record))
    .eq("active_attempt_no", input.record.active_attempt_no || 1)
    .eq("active_external_task_id", input.externalTaskId);
}

type RoutedImageResult =
  | {
      kind: "url";
      resultUrl: string;
      costTime?: number;
    }
  | {
      kind: "data_url";
      dataUrl: string;
      providerRequestId?: string;
      costTime?: number;
    };

async function finalizeResult(input: {
  record: ImageGeneration;
  externalTaskId: string;
  result: RoutedImageResult;
  source: TransitionSource;
}) {
  const { gateImageOutput, readModeratedTask } = await import('@/lib/content-moderation-output');
  if (await gateImageOutput(input.record, input.result.kind === 'data_url' ? input.result.dataUrl : input.result.resultUrl, input.externalTaskId)) {
    return await readModeratedTask('image',input.record.uuid);
  }
  const provider = currentProvider(input.record);
  const attemptNo = input.record.active_attempt_no || 1;
  const now = nowIso();
  console.info(LOG_PREFIX, {
    event: "result_delivery_claim_started",
    generationId: input.record.uuid,
    provider,
    attemptNo,
    externalTaskId: input.externalTaskId,
    source: input.source,
  });
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      provider_last_state: "finalizing",
      provider_next_poll_at: null,
      provider_error_details: {
        provider,
        externalTaskId: input.externalTaskId,
        attemptNo,
        routeStageIndex: currentRouteStageIndex(input.record),
        routeStageAttemptNo: currentRouteStageAttemptNo(input.record),
        ...(input.result.kind === "url"
          ? { providerOutputUrl: input.result.resultUrl }
          : { providerRequestId: input.result.providerRequestId }),
        resultStoredInR2: false,
      },
      updated_at: now,
    })
    .eq("uuid", input.record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", provider)
    .eq("active_attempt_no", attemptNo)
    .eq("active_external_task_id", input.externalTaskId)
    .neq("provider_last_state", "finalizing")
    .select("*")
    .maybeSingle();
  if (error) throw error;
  const claimed = data as ImageGeneration | null;
  if (!claimed) {
    console.info(LOG_PREFIX, {
      event: "result_delivery_claim_skipped",
      generationId: input.record.uuid,
      provider,
      attemptNo,
      reason: "stale_or_duplicate",
    });
    return (await findImageGenerationByUuid(input.record.uuid)) || input.record;
  }

  try {
    console.info(LOG_PREFIX, {
      event: "result_download_validation_r2_started",
      generationId: claimed.uuid,
      provider,
      attemptNo,
    });
    const stored =
      input.result.kind === "data_url"
        ? await validateAndStoreGeneratedImageDataUrl({
            dataUrl: input.result.dataUrl,
            userUuid: claimed.user_uuid,
            generationUuid: claimed.uuid,
            provider,
          })
        : await downloadValidateAndStoreGeneratedImage({
            sourceUrl: input.result.resultUrl,
            userUuid: claimed.user_uuid,
            generationUuid: claimed.uuid,
            provider,
            ...(provider === "replicate" && process.env.REPLICATE_API_TOKEN
              ? {
                  headers: {
                    Authorization: `Bearer ${process.env.REPLICATE_API_TOKEN}`,
                  },
                }
              : {}),
          });
    const plan = routePlan(claimed);
    const { data: completedData, error: completeError } = await getSupabaseClient()
      .from(getTableName("image_generations"))
      .update({
        status: ImageGenerationStatus.Completed,
        generated_image_url: stored.url,
        r2_url: stored.url,
        provider_last_state: "succeeded",
        provider_next_poll_at: null,
        provider_poll_failures: 0,
        fallback_status:
          isFallbackTarget(plan, provider, currentModel(claimed))
            ? "succeeded"
            : claimed.fallback_status || "none",
        cost_time: input.result.costTime,
        error_message: "",
        provider_error_code: "200",
        provider_error_message: "success",
        provider_error_stage: `${provider}_${input.source}_completed`,
        provider_error_at: nowIso(),
        provider_error_details: {
          provider,
          externalTaskId: input.externalTaskId,
          attemptNo,
          routeStageIndex: currentRouteStageIndex(claimed),
          routeStageAttemptNo: currentRouteStageAttemptNo(claimed),
          ...(input.result.kind === "data_url"
            ? { providerRequestId: input.result.providerRequestId }
            : {}),
          resultStoredInR2: true,
          width: stored.width,
          height: stored.height,
          bytes: stored.bytes,
          completionSource: input.source,
        },
        updated_at: nowIso(),
      })
      .eq("uuid", claimed.uuid)
      .eq("status", ImageGenerationStatus.Processing)
      .eq("actual_provider", provider)
      .eq("active_attempt_no", attemptNo)
      .eq("active_external_task_id", input.externalTaskId)
      .eq("provider_last_state", "finalizing")
      .select("*")
      .maybeSingle();
    if (completeError) throw completeError;
    const completed = completedData as ImageGeneration | null;
    if (!completed) return (await findImageGenerationByUuid(claimed.uuid)) || claimed;
    console.info(LOG_PREFIX, {
      event: "image_generation_completed",
      generationId: completed.uuid,
      userUuid: completed.user_uuid,
      provider,
      model: completed.actual_model || plan.primary.model,
      attemptNo,
      externalTaskId: input.externalTaskId,
      source: input.source,
      storedInR2: true,
      width: stored.width,
      height: stored.height,
      bytes: stored.bytes,
      fallbackUsed: isFallbackTarget(plan, provider, currentModel(completed)),
    });
    await appendImageProviderAttemptEvent(
      completed.uuid,
      event({
        record: completed,
        provider,
        model: completed.actual_model || plan.primary.model,
        event: "image_generation_completed",
        status: "succeeded",
        source: "finalizer",
        trigger:
          input.source === "webhook"
            ? "provider_webhook"
            : input.source === "submission"
              ? "provider_response"
              : "provider_poll",
        outcome: "accepted",
        externalTaskId: input.externalTaskId,
      }),
    ).catch(() => undefined);
    return completed;
  } catch (deliveryError) {
    console.error(LOG_PREFIX, {
      event: "result_download_validation_r2_failed",
      generationId: claimed.uuid,
      userUuid: claimed.user_uuid,
      provider,
      attemptNo,
      externalTaskId: input.externalTaskId,
      action:
        input.result.kind === "data_url"
          ? "fail_after_inline_delivery_retries"
          : "retry_delivery_on_next_poll",
      errorCode: normalizedLogErrorCode(deliveryError),
    });
    await getSupabaseClient()
      .from(getTableName("image_generations"))
      .update({
        provider_last_state: "finalize_failed",
        provider_next_poll_at:
          input.result.kind === "data_url"
            ? null
            : nowIso(NORMAL_POLL_INTERVAL_MS),
        provider_error_code: "result_delivery_failed",
        provider_error_message: truncate(deliveryError),
        provider_error_stage:
          input.result.kind === "data_url"
            ? "inline_result_validation_or_r2"
            : "result_download_or_r2",
        provider_error_at: nowIso(),
        updated_at: nowIso(),
      })
      .eq("uuid", claimed.uuid)
      .eq("status", ImageGenerationStatus.Processing)
      .eq("actual_provider", provider)
      .eq("active_attempt_no", attemptNo)
      .eq("active_external_task_id", input.externalTaskId)
      .eq("provider_last_state", "finalizing");
    const latest = (await findImageGenerationByUuid(claimed.uuid)) || claimed;
    if (input.result.kind === "data_url") {
      return failFinal({
        record: latest,
        provider,
        externalTaskId: input.externalTaskId,
        code: "inline_result_delivery_failed",
        message: truncate(deliveryError),
        stage: `${provider}_inline_result_delivery`,
        kind: "technical",
      });
    }
    return latest;
  }
}

async function handleProviderStatus(input: {
  record: ImageGeneration;
  externalTaskId: string;
  status: ProviderTaskStatus;
  source: "polling" | "webhook";
}) {
  if (input.status.status === "processing") {
    await updatePoll({
      record: input.record,
      externalTaskId: input.externalTaskId,
      state: input.status.rawState,
      failed: false,
    });
    return (await findImageGenerationByUuid(input.record.uuid)) || input.record;
  }
  if (input.status.status === "succeeded") {
    console.info(LOG_PREFIX, {
      event: "provider_terminal_status_received",
      generationId: input.record.uuid,
      userUuid: input.record.user_uuid,
      provider: currentProvider(input.record),
      attemptNo: input.record.active_attempt_no || 1,
      externalTaskId: input.externalTaskId,
      status: "succeeded",
      source: input.source,
    });
    return finalizeResult({
      record: input.record,
      externalTaskId: input.externalTaskId,
      result: {
        kind: "url",
        resultUrl: input.status.resultUrl,
        costTime: input.status.costTime,
      },
      source: input.source,
    });
  }
  console.warn(LOG_PREFIX, {
    event: "provider_terminal_status_received",
    generationId: input.record.uuid,
    userUuid: input.record.user_uuid,
    provider: currentProvider(input.record),
    attemptNo: input.record.active_attempt_no || 1,
    externalTaskId: input.externalTaskId,
    status: "failed",
    errorCode: normalizedLogErrorCode(
      input.status.code || input.status.rawState,
    ),
    source: input.source,
  });
  const failureCode = input.status.code || input.status.rawState;
  const requeryReason = sameTaskRequeryReason(input.status);
  if (requeryReason) {
    const requeryCount = sameTaskRequeryCount(input.record, requeryReason);
    if (requeryCount < SAME_TASK_REQUERY_LIMIT) {
      await updatePoll({
        record: input.record,
        externalTaskId: input.externalTaskId,
        state: input.status.rawState,
        failed: true,
        error: input.status.message,
        requeryReason,
        failureCountBase: requeryCount,
      });
      return (await findImageGenerationByUuid(input.record.uuid)) || input.record;
    }
  }
  const kind = failureKind(failureCode, input.status.message);
  if (canRetryFreeTextTargetFailure(input.record, kind, input.status.message)) {
    const claimed = await claimActiveFreeTextTargetRetry({
      record: input.record,
      externalTaskId: input.externalTaskId,
      code: failureCode,
      message: input.status.message,
      kind,
      source: input.source,
    });
    if (claimed) return submitAttempt(claimed, input.source, true);
    return (await findImageGenerationByUuid(input.record.uuid)) || input.record;
  }
  return fallbackOrFail({
    record: input.record,
    externalTaskId: input.externalTaskId,
    code: failureCode,
    message: input.status.message,
    source: input.source,
  });
}

export async function recoverRoutedTaskFromWebhook(input: {
  record: ImageGeneration;
  provider: RoutedImageProvider;
  attemptNo: number;
  externalTaskId: string;
}) {
  if (input.record.request_params?.hubModel || input.record.active_external_task_id) return input.record;
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      ...providerTaskField(input.provider, input.externalTaskId),
      active_external_task_id: input.externalTaskId,
      provider_last_state: "processing",
      provider_next_poll_at: null,
      updated_at: nowIso(),
    })
    .eq("uuid", input.record.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", input.provider)
    .eq("active_attempt_no", input.attemptNo)
    .is("active_external_task_id", null)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  const recovered = data as ImageGeneration | null;
  if (recovered) {
    console.info(LOG_PREFIX, {
      event: "provider_task_recovered_from_webhook",
      generationId: recovered.uuid,
      provider: input.provider,
      attemptNo: input.attemptNo,
      externalTaskId: input.externalTaskId,
    });
  }
  return recovered || input.record;
}

export async function handleRoutedImageWebhook(input: {
  record: ImageGeneration;
  provider: RoutedImageProvider;
  attemptNo: number;
  externalTaskId: string;
  status: ProviderTaskStatus;
}) {
  if (input.record.request_params?.hubModel) return input.record;
  console.info(LOG_PREFIX, {
    event: "provider_webhook_received",
    generationId: input.record.uuid,
    userUuid: input.record.user_uuid,
    provider: input.provider,
    attemptNo: input.attemptNo,
    externalTaskId: input.externalTaskId,
    providerStatus: input.status.status,
  });
  if (
    input.record.status === ImageGenerationStatus.Completed ||
    input.record.status === ImageGenerationStatus.Failed
  ) {
    console.info(LOG_PREFIX, {
      event: "provider_webhook_ignored",
      generationId: input.record.uuid,
      userUuid: input.record.user_uuid,
      provider: input.provider,
      attemptNo: input.attemptNo,
      reason: "terminal_generation",
    });
    return input.record;
  }
  if (
    currentProvider(input.record) !== input.provider ||
    (input.record.active_attempt_no || 1) !== input.attemptNo
  ) {
    console.info(LOG_PREFIX, {
      event: "provider_webhook_ignored",
      generationId: input.record.uuid,
      userUuid: input.record.user_uuid,
      provider: input.provider,
      attemptNo: input.attemptNo,
      reason: "stale_attempt",
    });
    return input.record;
  }
  let record = input.record;
  if (!record.active_external_task_id) {
    record = await recoverRoutedTaskFromWebhook(input);
  }
  if (record.active_external_task_id !== input.externalTaskId) {
    console.info(LOG_PREFIX, {
      event: "provider_webhook_ignored",
      generationId: record.uuid,
      userUuid: record.user_uuid,
      provider: input.provider,
      attemptNo: input.attemptNo,
      reason: "external_task_mismatch",
    });
    return record;
  }
  return handleProviderStatus({
    record,
    externalTaskId: input.externalTaskId,
    status: input.status,
    source: "webhook",
  });
}

export async function syncRoutedImageGenerationStatus(
  initialRecord: ImageGeneration,
) {
  if (initialRecord.status === ImageGenerationStatus.Failed) {
    if (
      initialRecord.refund_status === "pending" ||
      initialRecord.refund_status === "failed"
    ) {
      await reconcileImageGenerationRefund(initialRecord);
      return (await findImageGenerationByUuid(initialRecord.uuid)) || initialRecord;
    }
    return initialRecord;
  }
  if (initialRecord.status === ImageGenerationStatus.Completed) return initialRecord;

  const provider = currentProvider(initialRecord);
  const externalTaskId = initialRecord.active_external_task_id;
  if (!externalTaskId) {
    if (ageMs(initialRecord.active_attempt_started_at) <= CREATE_OUTCOME_UNKNOWN_TIMEOUT_MS) {
      return initialRecord;
    }
    console.warn(LOG_PREFIX, {
      event: "provider_create_outcome_unknown_timeout",
      generationId: initialRecord.uuid,
      userUuid: initialRecord.user_uuid,
      provider,
      attemptNo: initialRecord.active_attempt_no || 1,
      action: "fallback_or_fail",
    });
    return fallbackOrFail({
      record: initialRecord,
      code: "create_outcome_unknown_timeout",
      message: `${provider} create outcome remained unknown`,
      source: "polling",
    });
  }

  if (ageMs(initialRecord.active_attempt_started_at) > PROVIDER_TIMEOUT_MS[provider]) {
    console.warn(LOG_PREFIX, {
      event: "provider_processing_timeout",
      generationId: initialRecord.uuid,
      userUuid: initialRecord.user_uuid,
      provider,
      attemptNo: initialRecord.active_attempt_no || 1,
      externalTaskId,
      timeoutMs: PROVIDER_TIMEOUT_MS[provider],
      action: canRetryFreeTextTargetFailure(
        initialRecord,
        "technical",
        "processing_timeout",
      )
        ? "retry_free_text_current_provider"
        : "fallback_or_fail",
    });
    if (
      canRetryFreeTextTargetFailure(
        initialRecord,
        "technical",
        "processing_timeout",
      )
    ) {
      const claimed = await claimActiveFreeTextTargetRetry({
        record: initialRecord,
        externalTaskId,
        code: "processing_timeout",
        message: `${provider} generation exceeded its processing timeout`,
        kind: "technical",
        source: "polling",
      });
      if (claimed) return submitAttempt(claimed, "polling", true);
      return (await findImageGenerationByUuid(initialRecord.uuid)) || initialRecord;
    }
    return fallbackOrFail({
      record: initialRecord,
      externalTaskId,
      code: "processing_timeout",
      message: `${provider} generation exceeded its processing timeout`,
      source: "polling",
    });
  }

  // Workers AI Schnell returns the image synchronously. While that request is
  // still running there is no external query endpoint to call. If the server
  // disappears after activation, the timeout path above advances the route.
  if (provider === "cloudflare") return initialRecord;

  const claimed = await claimImageProviderPoll({
    generationUuid: initialRecord.uuid,
    attemptNo: initialRecord.active_attempt_no || 1,
    externalTaskId,
    leaseUntil: nowIso(POLL_LEASE_MS),
  });
  if (!claimed) return (await findImageGenerationByUuid(initialRecord.uuid)) || initialRecord;

  try {
    const status = await queryProviderTask(
      provider,
      externalTaskId,
      currentModel(claimed),
    );
    return handleProviderStatus({
      record: claimed,
      externalTaskId,
      status,
      source: "polling",
    });
  } catch (queryError) {
    if (isTaskMissingQueryError(queryError)) {
      const requeryReason: SameTaskRequeryReason = "task_missing";
      const requeryCount = sameTaskRequeryCount(claimed, requeryReason);
      if (requeryCount >= SAME_TASK_REQUERY_LIMIT) {
        if (
          canRetryFreeTextTargetFailure(
            claimed,
            "technical",
            "task_missing",
          )
        ) {
          const retryClaim = await claimActiveFreeTextTargetRetry({
            record: claimed,
            externalTaskId,
            code: "task_missing",
            message: truncate(queryError),
            kind: "technical",
            source: "polling",
          });
          if (retryClaim) return submitAttempt(retryClaim, "polling", true);
          return (await findImageGenerationByUuid(claimed.uuid)) || claimed;
        }
        return fallbackOrFail({
          record: claimed,
          externalTaskId,
          code: "task_missing",
          message: truncate(queryError),
          source: "polling",
        });
      }
      await updatePoll({
        record: claimed,
        externalTaskId,
        state: claimed.provider_last_state || "task_missing",
        failed: true,
        error: queryError,
        requeryReason,
        failureCountBase: requeryCount,
      });
      return (await findImageGenerationByUuid(claimed.uuid)) || claimed;
    }
    await updatePoll({
      record: claimed,
      externalTaskId,
      state: claimed.provider_last_state || "query_failed",
      failed: true,
      error: queryError,
    });
    return (await findImageGenerationByUuid(claimed.uuid)) || claimed;
  }
}

export function isRoutedImageGeneration(record: ImageGeneration) {
  return record.request_params?.runtime === "image-router-v1";
}
