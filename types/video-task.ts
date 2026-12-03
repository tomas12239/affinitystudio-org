export enum VideoTaskStatus {
  Pending = "pending",
  Moderating = "moderating",
  Processing = "processing",
  Completed = "completed",
  Failed = "failed",
  Canceled = "canceled",
}

export type VideoFallbackStatus =
  | "none"
  | "starting"
  | "processing"
  | "succeeded"
  | "failed"
  | "exhausted";

export type VideoProviderAttemptRole = "primary" | "retry" | "fallback";
export type VideoRefundStatus =
  | "none"
  | "pending"
  | "succeeded"
  | "failed"
  | "not_required";

export interface VideoProviderAttemptEvent {
  attemptNo: number;
  role: VideoProviderAttemptRole;
  provider: string;
  apiFamily: string;
  model: string;
  event: string;
  status: string;
  externalTaskId?: string;
  trigger?: string;
  errorCode?: string;
  errorMessage?: string;
  occurredAt: string;
}

export interface VideoTask {
  id: string;
  user_uuid: string;
  status: VideoTaskStatus;
  prompt: string;
  generation_type: "text_to_video" | "image_to_video" | "reference_to_video";
  resolution: string;
  duration: string;
  quality: string;
  requested_model_id?: string;
  model_type: string;
  aspect_ratio?: string;
  input_image_url?: string;
  input_audio_url?: string;
  output_video_url?: string;
  generated_video_url?: string;
  kie_task_id?: string;
  provider?: string;
  api_family?:
    | "kie_veo31"
    | "kie_jobs_seedance"
    | "kie_grok_imagine_15"
    | "agnes_video_v20";
  actual_provider?: string;
  actual_model_type?: string;
  actual_api_family?: string;
  active_external_task_id?: string | null;
  active_attempt_no?: number;
  fallback_status?: VideoFallbackStatus;
  fallback_started_at?: string | null;
  fallback_reason?: string | null;
  provider_attempts?: VideoProviderAttemptEvent[] | null;
  veo_retry_attempt_count?: number;
  veo_retry_claimed_at?: string | null;
  provider_last_polled_at?: string | null;
  provider_next_poll_at?: string | null;
  provider_poll_failures?: number;
  provider_last_state?: string | null;
  refund_status?: VideoRefundStatus;
  refund_attempted_at?: string | null;
  refund_error?: string | null;
  billing_context?: string;
  request_params?: Record<string, unknown> | null;
  credits_used?: number;
  retry_count?: number;
  error_message?: string | null;
  provider_error_code?: string | null;
  provider_error_message?: string | null;
  provider_error_stage?: string | null;
  provider_error_details?: Record<string, unknown> | null;
  provider_error_at?: string | null;
  priority?: number;
  cost_time?: number;
  created_at: string;
  updated_at: string;
}
