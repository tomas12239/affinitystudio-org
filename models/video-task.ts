import { getSupabaseClient, getTableName } from "@/models/db";
import {
  VideoProviderAttemptEvent,
  VideoTask,
  VideoTaskStatus,
} from "@/types/video-task";

// Migration-controlled fields kept as an explicit inventory for schema audits.
// Runtime fallback writes intentionally fail closed if migration 007 is missing.
export const OPTIONAL_VIDEO_TASK_COLUMNS = [
  "requested_model_id",
  "actual_provider",
  "actual_model_type",
  "actual_api_family",
  "active_external_task_id",
  "active_attempt_no",
  "fallback_status",
  "fallback_started_at",
  "fallback_reason",
  "provider_attempts",
  "veo_retry_attempt_count",
  "veo_retry_claimed_at",
  "provider_last_polled_at",
  "provider_next_poll_at",
  "provider_poll_failures",
  "provider_last_state",
  "refund_status",
  "refund_attempted_at",
  "refund_error",
] as const;

export async function insertVideoTask(task: VideoTask) {
  const { data, error } = await getSupabaseClient().from(getTableName("video_tasks")).insert(task).select().single();
  if (error) throw error;
  return data as VideoTask;
}

export async function findVideoTaskById(id: string) {
  const { data, error } = await getSupabaseClient().from(getTableName("video_tasks")).select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (data?.status === 'moderating') {
    const { resumeModeratedOutput } = await import('@/lib/content-moderation-output');
    await resumeModeratedOutput(id);
    const fresh = await getSupabaseClient().from(getTableName('video_tasks')).select('*').eq('id',id).maybeSingle();
    if (fresh.error) throw fresh.error;
    return fresh.data as VideoTask | null;
  }
  return data as VideoTask | null;
}

/** Compare-and-set against the reservation's atomic credits_used update. */
export async function failUnchargedVideoTrial(id: string) {
  const { data, error } = await getSupabaseClient().from(getTableName("video_tasks"))
    .update({ status: VideoTaskStatus.Failed, error_message: "generation_failed", refund_status: "not_required", provider_error_stage: "trial_reservation_incomplete", updated_at: new Date().toISOString() })
    .eq("id", id).eq("status", VideoTaskStatus.Processing).eq("credits_used", 0)
    .contains("request_params", { trial: true }).is("active_external_task_id", null)
    .select("*").maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}

export async function findVideoTaskByKieTaskId(kieTaskId: string) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("video_tasks"))
    .select("*")
    .eq("kie_task_id", kieTaskId)
    .maybeSingle();
  if (error) throw error;
  if (data) return data as VideoTask;

  const historical = await supabase
    .rpc(getTableName("find_video_task_by_external_task_id"), {
      p_external_task_id: kieTaskId,
    })
    .maybeSingle();
  if (historical.error) throw historical.error;
  return historical.data as VideoTask | null;
}

export async function findVideoTaskByActiveExternalTaskId(
  activeExternalTaskId: string
) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("video_tasks"))
    .select("*")
    .eq("active_external_task_id", activeExternalTaskId)
    .maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}

export async function updateVideoTask(id: string, updates: Partial<VideoTask>) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("video_tasks"))
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as VideoTask;
}

export async function updateVideoTaskStatus(id: string, status: VideoTaskStatus, updates: Partial<VideoTask> = {}) {
  return updateVideoTask(id, { ...updates, status });
}

export async function updateVideoTaskIfStatus(
  id: string,
  expectedStatus: VideoTaskStatus,
  updates: Partial<VideoTask>
) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("video_tasks"))
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", expectedStatus)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}

/** Only one webhook/polling worker may move a processing task into a terminal state. */
export async function completeProcessingVideoTask(id: string, status: VideoTaskStatus.Completed | VideoTaskStatus.Failed, updates: Partial<VideoTask> = {}) {
  const { data, error } = await getSupabaseClient().from(getTableName("video_tasks"))
    .update({ ...updates, status, updated_at: new Date().toISOString() })
    .eq("id", id).eq("status", VideoTaskStatus.Processing).select().maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}

export async function appendVideoProviderAttemptEvent(
  id: string,
  event: VideoProviderAttemptEvent
) {
  const { data, error } = await getSupabaseClient().rpc(
    getTableName("append_video_provider_attempt_event"),
    {
      p_task_id: id,
      p_event: event,
    }
  );
  if (error) {
    console.error("[VideoProviderHistory]", {
      event: "attempt_event_append_failed",
      localTaskId: id,
      attemptNo: event.attemptNo,
      provider: event.provider,
      apiFamily: event.apiFamily,
      error: error.message,
    });
    return false;
  }
  return data === true;
}

export async function claimVeoRetryAttempt(input: {
  taskId: string;
  failedExternalTaskId: string;
  maxAttempts: number;
  event: VideoProviderAttemptEvent;
}) {
  const { data, error } = await getSupabaseClient()
    .rpc(getTableName("claim_veo_retry"), {
      p_task_id: input.taskId,
      p_failed_external_task_id: input.failedExternalTaskId,
      p_max_attempts: input.maxAttempts,
      p_event: input.event,
    })
    .maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}

export async function finishVeoRetryAttempt(input: {
  taskId: string;
  retryAttempt: number;
  externalTaskId: string;
  attemptNo?: number;
  updates?: Partial<VideoTask>;
}) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("video_tasks"))
    .update({
      ...(input.updates || {}),
      kie_task_id: input.externalTaskId,
      active_external_task_id: input.externalTaskId,
      active_attempt_no: input.attemptNo || input.retryAttempt + 1,
      veo_retry_claimed_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.taskId)
    .eq("status", VideoTaskStatus.Processing)
    .eq("fallback_status", "none")
    .eq("veo_retry_attempt_count", input.retryAttempt)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}

export async function releaseVeoRetryAttempt(input: {
  taskId: string;
  retryAttempt: number;
  updates?: Partial<VideoTask>;
}) {
  const { error } = await getSupabaseClient()
    .from(getTableName("video_tasks"))
    .update({
      ...(input.updates || {}),
      veo_retry_claimed_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.taskId)
    .eq("status", VideoTaskStatus.Processing)
    .eq("veo_retry_attempt_count", input.retryAttempt);
  if (error) throw error;
}

export async function claimVideoStageRetry(input: {
  task: VideoTask;
  provider: string;
  apiFamily: string;
  failedExternalTaskId: string;
  maxRetries: number;
  event: VideoProviderAttemptEvent;
}) {
  const retryCount = input.task.veo_retry_attempt_count || 0;
  if (retryCount >= input.maxRetries) return null;
  const nextRetryCount = retryCount + 1;
  const nextAttemptNo = Math.max(input.task.active_attempt_no || 1, retryCount + 1) + 1;
  let query = getSupabaseClient()
    .from(getTableName("video_tasks"))
    .update({
      veo_retry_attempt_count: nextRetryCount,
      veo_retry_claimed_at: new Date().toISOString(),
      active_attempt_no: nextAttemptNo,
      provider_attempts: [...(input.task.provider_attempts || []), input.event],
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.task.id)
    .eq("status", VideoTaskStatus.Processing)
    .eq("actual_provider", input.provider)
    .eq("actual_api_family", input.apiFamily)
    .eq("veo_retry_attempt_count", retryCount)
    .or(`veo_retry_claimed_at.is.null,veo_retry_claimed_at.lt.${new Date(Date.now() - 120_000).toISOString()}`);
  query = input.failedExternalTaskId
    ? query.eq("active_external_task_id", input.failedExternalTaskId)
    : query.is("active_external_task_id", null);
  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}

export async function finishVideoStageRetry(input: {
  taskId: string;
  provider: string;
  apiFamily: string;
  retryCount: number;
  externalTaskId: string;
  updates?: Partial<VideoTask>;
}) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("video_tasks"))
    .update({
      ...(input.updates || {}),
      active_external_task_id: input.externalTaskId,
      veo_retry_claimed_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.taskId)
    .eq("status", VideoTaskStatus.Processing)
    .eq("actual_provider", input.provider)
    .eq("actual_api_family", input.apiFamily)
    .eq("veo_retry_attempt_count", input.retryCount)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}

export async function releaseVideoStageRetry(input: {
  taskId: string;
  provider: string;
  apiFamily: string;
  retryCount: number;
  updates?: Partial<VideoTask>;
}) {
  const { error } = await getSupabaseClient()
    .from(getTableName("video_tasks"))
    .update({
      ...(input.updates || {}),
      veo_retry_claimed_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.taskId)
    .eq("status", VideoTaskStatus.Processing)
    .eq("actual_provider", input.provider)
    .eq("actual_api_family", input.apiFamily)
    .eq("veo_retry_attempt_count", input.retryCount);
  if (error) throw error;
}

export async function transitionVideoProvider(input: {
  task: VideoTask;
  expectedProvider: string;
  expectedApiFamily: string;
  failedExternalTaskId: string;
  provider: string;
  model: string;
  apiFamily: NonNullable<VideoTask["api_family"]>;
  event: VideoProviderAttemptEvent;
}) {
  let query = getSupabaseClient()
    .from(getTableName("video_tasks"))
    .update({
      provider: input.provider,
      model_type: input.model,
      api_family: input.apiFamily,
      actual_provider: input.provider,
      actual_model_type: input.model,
      actual_api_family: input.apiFamily,
      active_external_task_id: null,
      active_attempt_no: Math.max(input.task.active_attempt_no || 1, 1) + 1,
      veo_retry_attempt_count: 0,
      veo_retry_claimed_at: null,
      provider_last_state: "starting",
      provider_attempts: [...(input.task.provider_attempts || []), input.event],
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.task.id)
    .eq("status", VideoTaskStatus.Processing)
    .eq("actual_provider", input.expectedProvider)
    .eq("actual_api_family", input.expectedApiFamily)
    .is("veo_retry_claimed_at", null);
  query = input.failedExternalTaskId
    ? query.eq("active_external_task_id", input.failedExternalTaskId)
    : query.is("active_external_task_id", null);
  const { data, error } = await query.select("*").maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}

export async function claimVideoFallback(input: {
  taskId: string;
  failedExternalTaskId: string;
  attemptNo: number;
  actualProvider: string;
  actualModelType: string;
  actualApiFamily: string;
  fallbackReason: string;
  event: VideoProviderAttemptEvent;
}) {
  const { data, error } = await getSupabaseClient()
    .rpc(getTableName("claim_video_fallback"), {
      p_task_id: input.taskId,
      p_failed_external_task_id: input.failedExternalTaskId,
      p_attempt_no: input.attemptNo,
      p_actual_provider: input.actualProvider,
      p_actual_model_type: input.actualModelType,
      p_actual_api_family: input.actualApiFamily,
      p_fallback_reason: input.fallbackReason,
      p_event: input.event,
    })
    .maybeSingle();
  if (error) {
    console.error("[VideoFallback]", {
      event: "fallback_claim_failed",
      localTaskId: input.taskId,
      attemptNo: input.attemptNo,
      error: error.message,
    });
    return null;
  }
  return data as VideoTask | null;
}

export async function activateVideoFallback(input: {
  taskId: string;
  attemptNo: number;
  externalTaskId: string;
  diagnostics?: Partial<VideoTask>;
}) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("video_tasks"))
    .update({
      active_external_task_id: input.externalTaskId,
      fallback_status: "processing",
      provider_next_poll_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      ...(input.diagnostics || {}),
    })
    .eq("id", input.taskId)
    .eq("status", VideoTaskStatus.Processing)
    .eq("fallback_status", "starting")
    .eq("active_attempt_no", input.attemptNo)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}

export async function claimVideoProviderPoll(input: {
  taskId: string;
  attemptNo: number;
  nextPollAt: string;
}) {
  const { data, error } = await getSupabaseClient()
    .rpc(getTableName("claim_video_provider_poll"), {
      p_task_id: input.taskId,
      p_attempt_no: input.attemptNo,
      p_next_poll_at: input.nextPollAt,
    })
    .maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}

export async function claimProviderRequestSlot(input: {
  providerKey: string;
  minIntervalMs: number;
}) {
  const { data, error } = await getSupabaseClient().rpc(
    getTableName("claim_provider_request_slot"),
    {
      p_provider_key: input.providerKey,
      p_min_interval_ms: Math.max(1, Math.floor(input.minIntervalMs)),
    },
  );
  if (error) throw error;
  return data === true;
}

export async function recordVideoProviderPollResult(input: {
  taskId: string;
  attemptNo: number;
  externalTaskId: string;
  providerState?: string;
  nextPollAt: string;
  failed: boolean;
}) {
  const currentFailures = input.failed
    ? (await findVideoTaskById(input.taskId))?.provider_poll_failures || 0
    : 0;
  const { error } = await getSupabaseClient()
    .from(getTableName("video_tasks"))
    .update({
      provider_next_poll_at: input.nextPollAt,
      provider_poll_failures: input.failed ? currentFailures + 1 : 0,
      ...(input.providerState
        ? { provider_last_state: input.providerState }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.taskId)
    .eq("status", VideoTaskStatus.Processing)
    .eq("active_attempt_no", input.attemptNo)
    .eq("active_external_task_id", input.externalTaskId);
  if (error) throw error;
}

export async function getVideoTasksByUserUuid(userUuid: string, limit = 50) {
  const { data, error } = await getSupabaseClient().from(getTableName("video_tasks")).select("*").eq("user_uuid", userUuid).order("created_at", { ascending: false }).limit(limit);
  if (error) throw error; return (data || []) as VideoTask[];
}
export async function getUserProcessingVideoTasksCount(userUuid: string) {
  const { count, error } = await getSupabaseClient().from(getTableName("video_tasks")).select("*", { count: "exact", head: true }).eq("user_uuid", userUuid).eq("status", VideoTaskStatus.Processing);
  if (error) throw error; return count || 0;
}

export async function getUserRecentProcessingVideoTasksCount(
  userUuid: string,
  windowMinutes: number
) {
  const safeWindowMinutes = Number.isFinite(windowMinutes)
    ? Math.max(1, Math.floor(windowMinutes))
    : 15;
  const since = new Date(
    Date.now() - safeWindowMinutes * 60 * 1000
  ).toISOString();
  const { count, error } = await getSupabaseClient()
    .from(getTableName("video_tasks"))
    .select("*", { count: "exact", head: true })
    .eq("user_uuid", userUuid)
    .in("status", [VideoTaskStatus.Processing, VideoTaskStatus.Moderating])
    .gte("created_at", since);
  if (error) throw error;
  return count || 0;
}

export async function getUserTrialVideoTaskUsage(input: {
  userUuid: string;
  requestedModelId: string;
  resolution: string;
  duration: string;
}) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("video_tasks"))
    .select("status")
    .eq("user_uuid", input.userUuid)
    .eq("requested_model_id", input.requestedModelId)
    .eq("resolution", input.resolution)
    .eq("duration", input.duration)
    .in("status", [VideoTaskStatus.Processing, VideoTaskStatus.Completed])
    .limit(2);
  if (error) throw error;

  const tasks = data || [];
  return {
    used: tasks.length,
    processing: tasks.filter(
      (task) => task.status === VideoTaskStatus.Processing
    ).length,
  };
}

/** Extending a shared cooldown must never shorten one written concurrently. */
export async function extendProviderCooldown(providerKey: string, delayMs: number) {
  const db = getSupabaseClient().from(getTableName("provider_request_slots"));
  const next = new Date(Date.now() + delayMs).toISOString();
  const row = { provider_key: providerKey, next_allowed_at: next, updated_at: new Date().toISOString() };
  const inserted = await db.upsert(row, { onConflict: "provider_key", ignoreDuplicates: true });
  if (inserted.error) throw inserted.error;
  const updated = await db.update(row).eq("provider_key", providerKey).lt("next_allowed_at", next);
  if (updated.error) throw updated.error;
}

export async function listDueAgnesTasks(limit = 20) {
  const { data, error } = await getSupabaseClient().from(getTableName("video_tasks"))
    .select("*").eq("status", VideoTaskStatus.Processing).eq("actual_provider", "agnes")
    .eq("actual_api_family", "agnes_video_v20").gt("credits_used", 0)
    .is("active_external_task_id", null)
    .in("provider_last_state", ["agnes_waiting", "agnes_dispatching"])
    .lte("provider_next_poll_at", new Date().toISOString())
    .order("provider_next_poll_at", { ascending: true, nullsFirst: true }).limit(limit);
  if (error) throw error;
  return (data || []) as VideoTask[];
}

/** Single winner; an abandoned dispatch is never automatically sent again. */
export async function claimAgnesQueuedTask(task: VideoTask) {
  const { data, error } = await getSupabaseClient().from(getTableName("video_tasks"))
    .update({ provider_last_state: "agnes_dispatching", provider_next_poll_at: new Date(Date.now() + 120_000).toISOString(), updated_at: new Date().toISOString() })
    .eq("id", task.id).eq("status", VideoTaskStatus.Processing)
    .eq("provider_last_state", "agnes_waiting").is("active_external_task_id", null)
    .lte("provider_next_poll_at", new Date().toISOString()).select("*").maybeSingle();
  if (error) throw error;
  return data as VideoTask | null;
}
