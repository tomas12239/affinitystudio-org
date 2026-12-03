import {
  VideoProviderAttemptEvent,
  VideoTask,
  VideoTaskStatus,
} from "@/types/video-task";

export interface InitialVideoTaskInput {
  id: string;
  userUuid: string;
  prompt: string;
  generationType: VideoTask["generation_type"];
  resolution: string;
  duration: string;
  requestedModelId: string;
  modelType: string;
  aspectRatio: string;
  inputImageUrl?: string;
  inputAudioUrl?: string;
  provider: string;
  apiFamily: NonNullable<VideoTask["api_family"]>;
  billingContext: string;
  requestParams: Record<string, unknown>;
  creditsUsed: number;
}

export function buildInitialVideoTask(input: InitialVideoTaskInput): VideoTask {
  const now = new Date().toISOString();
  const providerAttempts: VideoProviderAttemptEvent[] = [{
    attemptNo: 1,
    role: "primary",
    provider: input.provider,
    apiFamily: input.apiFamily,
    model: input.modelType,
    event: "video_attempt_starting",
    status: "starting",
    trigger: "user_request",
    occurredAt: now,
  }];

  return {
    id: input.id,
    user_uuid: input.userUuid,
    status: VideoTaskStatus.Processing,
    prompt: input.prompt,
    generation_type: input.generationType,
    resolution: input.resolution,
    duration: input.duration,
    quality: "standard",
    requested_model_id: input.requestedModelId,
    model_type: input.modelType,
    aspect_ratio: input.aspectRatio,
    input_image_url: input.inputImageUrl,
    input_audio_url: input.inputAudioUrl,
    provider: input.provider,
    api_family: input.apiFamily,
    actual_provider: input.provider,
    actual_model_type: input.modelType,
    actual_api_family: input.apiFamily,
    active_external_task_id: null,
    active_attempt_no: 1,
    fallback_status: "none",
    fallback_started_at: null,
    fallback_reason: null,
    provider_attempts: providerAttempts,
    veo_retry_attempt_count: 0,
    veo_retry_claimed_at: null,
    provider_last_polled_at: null,
    provider_next_poll_at: null,
    provider_poll_failures: 0,
    provider_last_state: null,
    refund_status: "none",
    refund_attempted_at: null,
    refund_error: null,
    provider_error_code: null,
    provider_error_message: null,
    provider_error_stage: null,
    provider_error_details: null,
    provider_error_at: null,
    billing_context: input.billingContext,
    request_params: input.requestParams,
    credits_used: input.creditsUsed,
    created_at: now,
    updated_at: now,
  };
}
