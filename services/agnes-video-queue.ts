import { claimAgnesQueuedTask, listDueAgnesTasks, updateVideoTask } from "@/models/video-task";
import { VideoTask } from "@/types/video-task";
import { AgnesVideoRequestError, createAgnesVideo } from "@/services/agnes-video";
import { applyAgnesVideoStatus, recordAgnesTaskCreated } from "@/services/agnes-video-task";
import { failVideoTaskAndRefundOnce } from "@/services/video-task-finalizer";
import { agnesBackoffMs, AGNES_QUEUE_DEADLINE_MS } from "@/services/agnes-backpressure";

export function canQueueAgnesError(error: unknown): error is AgnesVideoRequestError {
  return error instanceof AgnesVideoRequestError && !error.outcomeUnknown && (error.status === 429 || error.queueFullRejected);
}

export async function enqueueAgnesTask(task: VideoTask, error: AgnesVideoRequestError) {
  const attempts = Number(task.request_params?.agnesQueueAttempts || 0);
  return updateVideoTask(task.id, {
    active_external_task_id: null,
    provider_last_state: "agnes_waiting",
    provider_next_poll_at: new Date(Math.min(Date.parse(task.created_at) + AGNES_QUEUE_DEADLINE_MS, Date.now() + agnesBackoffMs(attempts, error.retryAfterMs))).toISOString(),
    provider_error_stage: "agnes_waiting_capacity",
    provider_error_code: String(error.status || 429),
    request_params: { ...task.request_params, agnesQueueAttempts: attempts + 1 },
  });
}

async function expire(task: VideoTask, code: string) {
  await failVideoTaskAndRefundOnce({ task, errorMessage: "generation_provider_failed_refunded", updates: { provider_error_code: code, provider_error_stage: "agnes_background_expired" } });
}

export async function runAgnesQueue() {
  const tasks = await listDueAgnesTasks();
  let processed = 0;
  // Keep each tick bounded; the oldest due tasks are selected first on the next tick.
  for (const task of tasks) {
    if (processed >= 2) break;
    processed++;
    try {
      const age = Date.now() - Date.parse(task.created_at);
      // Accepted jobs remain on the existing account-bound status polling path.
      if (task.active_external_task_id) continue;
      if (task.provider_last_state === "agnes_dispatching") {
        await expire(task, "submission_outcome_unknown");
        continue;
      }
      if (task.provider_last_state !== "agnes_waiting") continue;
      const claimed = await claimAgnesQueuedTask(task);
      if (!claimed) continue;
      if (age >= AGNES_QUEUE_DEADLINE_MS || Number(claimed.request_params?.agnesQueueAttempts || 0) >= 6) {
        await expire(claimed, "agnes_queue_deadline");
        continue;
      }
      let current = claimed;
      let created;
      try {
        created = await createAgnesVideo({
          prompt: claimed.prompt,
          imageUrls: Array.isArray(claimed.request_params?.imageUrls) ? claimed.request_params.imageUrls.filter((v: unknown): v is string => typeof v === "string") : [],
          resolution: claimed.resolution,
          aspectRatio: claimed.aspect_ratio || "16:9",
          durationSeconds: Number(claimed.request_params?.durationSeconds || parseInt(claimed.duration)),
          beforeSubmit: async (agnesAccountId) => {
            current = await updateVideoTask(claimed.id, { request_params: { ...current.request_params, agnesAccountId } });
          },
        });
      } catch (error) {
        if (canQueueAgnesError(error)) await enqueueAgnesTask(current, error);
        else await expire(current, "agnes_submission_stopped");
        continue;
      }
      // A persistence failure after acceptance leaves the dispatch lease intact;
      // the next tick refunds it instead of submitting again.
      const recorded = await recordAgnesTaskCreated({ task: current, ...created, submissionAttempt: (current.active_attempt_no || 1) + (current.request_params?.agnesVideoId ? 1 : 0) });
      await applyAgnesVideoStatus(recorded, created);
    } catch {
      console.error("[AgnesQueue] background task failed", { localTaskId: task.id });
    }
  }
  return { processed };
}
