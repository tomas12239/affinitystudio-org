import { getSupabaseClient, getTableName } from "@/models/db";
import { getVideoTrialPolicy } from "@/lib/trial-video-policy";

/** The RPC serializes the quota check and credit debit across tabs and routes. */
export async function reserveVideoTrial(taskId: string, userUuid: string, policy: NonNullable<ReturnType<typeof getVideoTrialPolicy>>) {
  const { data, error } = await getSupabaseClient().rpc(getTableName("reserve_video_trial"), {
    p_task_id: taskId, p_user_uuid: userUuid,
    p_credits: policy.credits, p_limit: policy.maxGenerations,
  });
  if (error) throw error;
  if (!["reserved", "trial_video_in_progress", "trial_video_limit_reached", "insufficient_credits"].includes(data)) {
    throw new Error("invalid_trial_reservation_result");
  }
  return data as "reserved" | "trial_video_in_progress" | "trial_video_limit_reached" | "insufficient_credits";
}
