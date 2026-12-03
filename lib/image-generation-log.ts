import { ImageGeneration } from "@/types/image-generation";

// Keep production logs joinable without leaking prompts, image URLs, provider
// payloads, cookies or API credentials.
export function imageGenerationLogContext(record: Pick<
  ImageGeneration,
  | "uuid"
  | "user_uuid"
  | "batch_id"
  | "batch_index"
  | "kie_task_id"
  | "grsai_task_id"
  | "status"
  | "credit_trans_no"
  | "refund_trans_no"
  | "actual_provider"
  | "actual_model"
  | "active_external_task_id"
  | "active_attempt_no"
  | "grsai_retry_count"
  | "fallback_status"
  | "refund_status"
>) {
  return {
    generation_id: record.uuid,
    user_uuid: record.user_uuid,
    batch_id: record.batch_id || undefined,
    batch_index: record.batch_index || undefined,
    kie_task_id: record.kie_task_id || undefined,
    grsai_task_id: record.grsai_task_id || undefined,
    status: record.status,
    actual_provider: record.actual_provider || undefined,
    actual_model: record.actual_model || undefined,
    active_external_task_id: record.active_external_task_id || undefined,
    active_attempt_no: record.active_attempt_no || undefined,
    grsai_retry_count: record.grsai_retry_count || 0,
    fallback_status: record.fallback_status || "none",
    refund_status: record.refund_status || "none",
    credit_trans_no: record.credit_trans_no || undefined,
    refund_trans_no: record.refund_trans_no || undefined,
  };
}
