import {
  ImageGeneration,
  ImageProviderAttemptEvent,
} from "@/types/image-generation";
import { getSupabaseClient, getTableName } from "@/models/db";

export enum ImageGenerationStatus {
  Pending = "pending",
  Moderating = "moderating",
  Processing = "processing", // 新增
  Completed = "completed",
  Failed = "failed",
}

export async function insertImageGeneration(imageGeneration: ImageGeneration) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generations"))
    .insert(imageGeneration);

  if (error) {
    throw error;
  }

  return data;
}

export async function findImageGenerationByUuid(
  uuid: string
): Promise<ImageGeneration | undefined> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generations"))
    .select("*")
    .eq("uuid", uuid)
    .single();

  if (error) {
    return undefined;
  }

  return data;
}

export async function findImageGenerationByKieTaskId(
  kie_task_id: string
): Promise<ImageGeneration | undefined> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generations"))
    .select("*")
    .eq("kie_task_id", kie_task_id)
    .single();

  if (error) {
    return undefined;
  }

  return data;
}

export async function findImageGenerationByGrsaiTaskId(
  grsai_task_id: string
): Promise<ImageGeneration | undefined> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generations"))
    .select("*")
    .eq("grsai_task_id", grsai_task_id)
    .single();

  if (error) {
    return undefined;
  }

  return data;
}

export async function findImageGenerationByReplicatePredictionId(
  predictionId: string
): Promise<ImageGeneration | undefined> {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .select("*")
    .eq("replicate_prediction_id", predictionId)
    .maybeSingle();

  if (error) throw error;
  return data || undefined;
}

export async function countProcessingUpscaylGenerations(input: {
  userUuid: string;
  model: string;
}) {
  const { count, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .select("id", { count: "exact", head: true })
    .eq("user_uuid", input.userUuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", "replicate")
    .eq("model", input.model);

  if (error) throw error;
  return count || 0;
}

export async function isUpscaylGenerationWithinConcurrencyLimit(input: {
  generationUuid: string;
  userUuid: string;
  model: string;
  limit: number;
}) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .select("uuid")
    .eq("user_uuid", input.userUuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", "replicate")
    .eq("model", input.model)
    .order("created_at", { ascending: true })
    .order("uuid", { ascending: true })
    .limit(input.limit);

  if (error) throw error;
  return (data || []).some((row) => row.uuid === input.generationUuid);
}

export async function attachReplicatePredictionIfActive(
  generationUuid: string,
  predictionId: string
): Promise<ImageGeneration | undefined> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generations"))
    .update({
      replicate_prediction_id: predictionId,
      active_external_task_id: predictionId,
      provider_last_state: "processing",
      provider_next_poll_at: null,
      provider_poll_failures: 0,
      updated_at: new Date().toISOString(),
    })
    .eq("uuid", generationUuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", "replicate")
    .is("replicate_prediction_id", null)
    .select("*")
    .maybeSingle();

  if (error) throw error;
  if (data) return data as ImageGeneration;

  const current = await findImageGenerationByUuid(generationUuid);
  if (current?.replicate_prediction_id === predictionId) return current;
  return undefined;
}

export async function attachRunwareUpscaylTaskIfActive(
  generationUuid: string,
  taskId: string,
): Promise<ImageGeneration | undefined> {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      active_external_task_id: taskId,
      provider_last_state: "processing",
      provider_next_poll_at: null,
      provider_poll_failures: 0,
      updated_at: new Date().toISOString(),
    })
    .eq("uuid", generationUuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", "runware")
    .is("active_external_task_id", null)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (data) return data as ImageGeneration;
  const current = await findImageGenerationByUuid(generationUuid);
  return current?.actual_provider === "runware" && current.active_external_task_id === taskId
    ? current : undefined;
}

export async function claimRunwareUpscaylFallback(input: {
  generationUuid: string;
  failedTaskId?: string;
  reason: string;
  replicateModel: string;
}): Promise<ImageGeneration | undefined> {
  const now = new Date().toISOString();
  let query = getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      actual_provider: "replicate",
      actual_model: input.replicateModel,
      active_external_task_id: null,
      replicate_prediction_id: null,
      active_attempt_no: 2,
      active_attempt_started_at: now,
      provider_last_state: "fallback_starting",
      provider_next_poll_at: null,
      provider_poll_failures: 0,
      fallback_status: "starting",
      fallback_started_at: now,
      fallback_reason: input.reason.slice(0, 500),
      updated_at: now,
    })
    .eq("uuid", input.generationUuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", "runware")
    .eq("fallback_status", "none");
  query = input.failedTaskId
    ? query.eq("active_external_task_id", input.failedTaskId)
    : query.is("active_external_task_id", null);
  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw error;
  return data || undefined;
}

export async function markRunwareFallbackProcessing(generationUuid: string) {
  const { error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({ fallback_status: "processing", updated_at: new Date().toISOString() })
    .eq("uuid", generationUuid)
    .eq("actual_provider", "replicate")
    .eq("fallback_status", "starting")
    .eq("status", ImageGenerationStatus.Processing);
  if (error) throw error;
}

export async function claimReplicateCreateRetry(input: {
  generationUuid: string;
  expectedAttemptNo: number;
  providerErrorCode: string;
  providerErrorMessage: string;
}): Promise<ImageGeneration | undefined> {
  const now = new Date().toISOString();
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      active_attempt_no: input.expectedAttemptNo + 1,
      active_attempt_started_at: now,
      provider_last_state: "retry_starting",
      provider_next_poll_at: null,
      provider_error_code: input.providerErrorCode.slice(0, 255),
      provider_error_message: input.providerErrorMessage.slice(0, 1000),
      provider_error_stage: "replicate_create_retry",
      provider_error_at: now,
      updated_at: now,
    })
    .eq("uuid", input.generationUuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", "replicate")
    .eq("active_attempt_no", input.expectedAttemptNo)
    .is("active_external_task_id", null)
    .is("replicate_prediction_id", null)
    .select("*")
    .maybeSingle();

  if (error) throw error;
  return data || undefined;
}

export async function claimReplicatePredictionRetry(input: {
  generation: ImageGeneration;
  failedPredictionId: string;
  providerErrorMessage: string;
}): Promise<ImageGeneration | undefined> {
  const now = new Date().toISOString();
  const expectedAttemptNo = input.generation.active_attempt_no || 1;
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      replicate_prediction_id: null,
      active_external_task_id: null,
      active_attempt_no: expectedAttemptNo + 1,
      active_attempt_started_at: now,
      generated_image_url: "",
      provider_last_state: "retry_starting",
      provider_next_poll_at: null,
      provider_poll_failures: 0,
      provider_error_code: "provider_transient_failure",
      provider_error_message: input.providerErrorMessage.slice(0, 1000),
      provider_error_stage: "replicate_prediction_retry",
      provider_error_at: now,
      provider_error_details: {
        ...(input.generation.provider_error_details || {}),
        previousPredictionId: input.failedPredictionId,
        retryAttemptNo: expectedAttemptNo + 1,
      },
      updated_at: now,
    })
    .eq("uuid", input.generation.uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", "replicate")
    .eq("active_attempt_no", expectedAttemptNo)
    .eq("active_external_task_id", input.failedPredictionId)
    .eq("replicate_prediction_id", input.failedPredictionId)
    .select("*")
    .maybeSingle();

  if (error) throw error;
  return data || undefined;
}

export async function claimReplicateImageFinalization(input: {
  generationUuid: string;
  predictionId: string;
  temporaryOutputUrl: string;
  provider?: "replicate" | "runware";
}): Promise<ImageGeneration | undefined> {
  const provider = input.provider || "replicate";
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      generated_image_url: input.temporaryOutputUrl,
      provider_last_state: "finalizing",
      provider_next_poll_at: null,
      provider_error_details: {
        provider,
        predictionId: input.predictionId,
        providerOutputUrl: input.temporaryOutputUrl,
        resultStoredInR2: false,
      },
      updated_at: new Date().toISOString(),
    })
    .eq("uuid", input.generationUuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", provider)
    .eq("active_external_task_id", input.predictionId)
    .neq("provider_last_state", "finalizing")
    .select("*")
    .maybeSingle();

  if (error) throw error;
  return data || undefined;
}

export async function completeReplicateImageFinalization(input: {
  generationUuid: string;
  predictionId: string;
  storedImageUrl: string;
  costTime?: number;
  provider?: "replicate" | "runware";
  fallbackSucceeded?: boolean;
}): Promise<ImageGeneration | undefined> {
  const now = new Date().toISOString();
  const provider = input.provider || "replicate";
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      status: ImageGenerationStatus.Completed,
      generated_image_url: input.storedImageUrl,
      r2_url: input.storedImageUrl,
      provider_last_state: "succeeded",
      provider_next_poll_at: null,
      provider_poll_failures: 0,
      provider_error_code: "200",
      provider_error_message: "success",
      provider_error_stage: `${provider}_finalized`,
      ...(input.fallbackSucceeded ? { fallback_status: "succeeded" } : {}),
      provider_error_at: now,
      error_message: "",
      cost_time: input.costTime,
      updated_at: now,
    })
    .eq("uuid", input.generationUuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", provider)
    .eq("active_external_task_id", input.predictionId)
    .eq("provider_last_state", "finalizing")
    .select("*")
    .maybeSingle();

  if (error) throw error;
  return data || undefined;
}

export async function releaseReplicateImageFinalization(input: {
  generationUuid: string;
  predictionId: string;
  error: string;
  provider?: "replicate" | "runware";
}) {
  const now = new Date().toISOString();
  const provider = input.provider || "replicate";
  const { error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .update({
      provider_last_state: "finalize_failed",
      provider_error_code: "r2_persist_failed",
      provider_error_message: input.error.slice(0, 1000),
      provider_error_stage: `${provider}_result_r2`,
      provider_error_at: now,
      provider_next_poll_at: now,
      updated_at: now,
    })
    .eq("uuid", input.generationUuid)
    .eq("status", ImageGenerationStatus.Processing)
    .eq("actual_provider", provider)
    .eq("active_external_task_id", input.predictionId)
    .eq("provider_last_state", "finalizing");

  if (error) throw error;
}

export async function findImageGenerationByExternalTaskId(
  externalTaskId: string
): Promise<ImageGeneration | undefined> {
  const { data, error } = await getSupabaseClient().rpc(
    getTableName("find_image_generation_by_external_task_id"),
    { p_external_task_id: externalTaskId }
  );

  if (error) throw error;
  return Array.isArray(data) ? data[0] : data || undefined;
}

export async function appendImageProviderAttemptEvent(
  generationUuid: string,
  event: ImageProviderAttemptEvent
) {
  const { data, error } = await getSupabaseClient().rpc(
    getTableName("append_image_provider_attempt_event"),
    {
      p_generation_uuid: generationUuid,
      p_event: event,
    }
  );
  if (error) throw error;
  return Boolean(data);
}

export async function claimGrsaiImageRetry(input: {
  generationUuid: string;
  failedExternalTaskId?: string;
  expectedAttemptNo: number;
  expectedRetryCount: number;
  event: ImageProviderAttemptEvent;
}): Promise<ImageGeneration | undefined> {
  const { data, error } = await getSupabaseClient().rpc(
    getTableName("claim_grsai_image_retry"),
    {
      p_generation_uuid: input.generationUuid,
      p_failed_external_task_id: input.failedExternalTaskId || null,
      p_expected_attempt_no: input.expectedAttemptNo,
      p_expected_retry_count: input.expectedRetryCount,
      p_event: input.event,
    }
  );
  if (error) throw error;
  return Array.isArray(data) ? data[0] : data || undefined;
}

export async function claimImageProviderFallback(input: {
  generationUuid: string;
  failedExternalTaskId?: string;
  expectedAttemptNo: number;
  expectedRetryCount: number;
  actualModel: string;
  reason: string;
  allowEarly: boolean;
  event: ImageProviderAttemptEvent;
}): Promise<ImageGeneration | undefined> {
  const { data, error } = await getSupabaseClient().rpc(
    getTableName("claim_image_provider_fallback"),
    {
      p_generation_uuid: input.generationUuid,
      p_failed_external_task_id: input.failedExternalTaskId || null,
      p_expected_attempt_no: input.expectedAttemptNo,
      p_expected_retry_count: input.expectedRetryCount,
      p_actual_model: input.actualModel,
      p_reason: input.reason,
      p_allow_early: input.allowEarly,
      p_event: input.event,
    }
  );
  if (error) throw error;
  return Array.isArray(data) ? data[0] : data || undefined;
}

export async function claimImageProviderPoll(input: {
  generationUuid: string;
  attemptNo: number;
  externalTaskId: string;
  leaseUntil: string;
}): Promise<ImageGeneration | undefined> {
  const { data, error } = await getSupabaseClient().rpc(
    getTableName("claim_image_provider_poll"),
    {
      p_generation_uuid: input.generationUuid,
      p_attempt_no: input.attemptNo,
      p_external_task_id: input.externalTaskId,
      p_lease_until: input.leaseUntil,
    }
  );
  if (error) throw error;
  return Array.isArray(data) ? data[0] : data || undefined;
}

export async function updateImageGeneration(
  uuid: string,
  updates: Partial<ImageGeneration>
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generations"))
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("uuid", uuid);

  if (error) throw error;
  return data;
}

export async function getImageGenerationsByUserUuid(
  user_uuid: string,
  page: number = 1,
  limit: number = 50
): Promise<ImageGeneration[] | undefined> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generations"))
    .select("*")
    .eq("user_uuid", user_uuid)
    .order("created_at", { ascending: false })
    .range((page - 1) * limit, page * limit - 1);

  if (error) {
    return undefined;
  }

  return data;
}

export async function findStaleProcessingImageGenerationsForUser(
  user_uuid: string,
  olderThanIso: string,
  limit: number = 3
): Promise<ImageGeneration[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generations"))
    .select("*")
    .eq("user_uuid", user_uuid)
    .eq("status", ImageGenerationStatus.Processing)
    .lt("created_at", olderThanIso)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) {
    return [];
  }

  return (data || []) as ImageGeneration[];
}

export async function updateImageGenerationStatus(
  uuid: string,
  status: ImageGenerationStatus
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generations"))
    .update({ status, updated_at: new Date().toISOString() })
    .eq("uuid", uuid);

  if (error) {
    throw error;
  }

  return data;
}

export async function deleteImageGeneration(uuid: string) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generations"))
    .delete()
    .eq("uuid", uuid);

  if (error) {
    throw error;
  }

  return data;
}
