export interface ImageGeneration {
  // Per-record UI metadata supplied by authenticated server pages; not persisted.
  presentation?: {
    modelLabel?: string;
    modeLabel: string;
    hideRegenerate: boolean;
    statusEndpoint: string;
  };
  uuid: string;
  user_uuid: string;
  original_image_url?: string;
  generated_image_url: string;
  theme: string;
  elements?: string;
  status: string;
  credits_used: number;
  created_at: string;
  updated_at: string;
  tool_type?:
    | "image_generation"
    | "upscayl"
    | "background_remover"
    | "watermark_remover";
  // kie.ai 相关字段（新增）
  kie_task_id?: string;
  kie_original_url?: string;
  grsai_task_id?: string;
  grsai_original_url?: string;
  replicate_prediction_id?: string;
  siray_task_id?: string;
  runware_task_id?: string;
  fal_request_id?: string;
  r2_url?: string;
  provider?: string; // 'replicate' | 'kie' | 'grsai'
  model?: string;
  error_message?: string;
  cost_time?: number;
  provider_error_code?: string;
  provider_error_message?: string;
  provider_error_stage?: string;
  provider_error_at?: string;
  // 批量生成可选关联字段；历史单图记录保持为空。
  batch_id?: string;
  batch_index?: number;
  // 积分扣除与退款流水，便于按单张任务排查和对账。
  credit_trans_no?: string;
  refund_trans_no?: string;
  // Provider fallback state. `provider`/`model` keep the user's original
  // selection; `actual_*` identify the currently executing attempt.
  actual_provider?:
    | "cloudflare"
    | "grsai"
    | "kie"
    | "replicate"
    | "evolink"
    | "siray"
    | "runware"
    | "fal"
    | string;
  actual_model?: string;
  active_external_task_id?: string;
  active_attempt_no?: number;
  active_attempt_started_at?: string;
  grsai_retry_count?: number;
  grsai_retry_claimed_at?: string;
  fallback_status?: "none" | "starting" | "processing" | "succeeded" | "exhausted";
  fallback_started_at?: string;
  fallback_reason?: string;
  provider_attempts?: ImageProviderAttemptEvent[];
  request_params?: ImageGenerationRequestParams;
  provider_last_polled_at?: string;
  provider_next_poll_at?: string;
  provider_poll_failures?: number;
  provider_last_state?: string;
  refund_status?: "none" | "pending" | "succeeded" | "failed";
  refund_attempted_at?: string;
  refund_error?: string;
  provider_error_details?: Record<string, unknown>;
  source_metadata?: Record<string, unknown>;
  downloaded_at?: string;
}

export interface ImageGenerationRequestParams {
  prompt: string;
  style?: string;
  generationPrompt?: string;
  mode:
    | "t2i"
    | "edit"
    | "upscale"
    | "background_remover"
    | "watermark_remover";
  aspectRatio: string;
  imageSize: string;
  publicImageUrls: string[];
  requestedModel: string;
  grsaiModel: string;
  kieFallbackModel: string;
  tool?:
    | "face_swap"
    | "image_generation"
    | "upscayl"
    | "background_remover"
    | "watermark_remover";
  upscaleScale?: number;
  faceEnhance?: boolean;
  runtime?: "direct-image-v1" | "image-router-v1" | "selected-image-v1" | "face-swap-v1";
  hubModel?: string;
  hubAdmissionReady?: boolean;
  hubEntry?: "kie" | "grsai";
  requestFingerprint?: string;
  routeKey?:
    | "free_t2i_standard"
    | "free_t2i_complex"
    | "free_t2i_enhanced"
    | "paid_t2i"
    | "free_edit"
    | "paid_edit";
  primaryProvider?: "cloudflare" | "replicate" | "grsai" | "evolink" | "siray" | "runware" | "fal" | "kie";
  primaryModel?: string;
  fallbackProvider?: "cloudflare" | "replicate" | "grsai" | "evolink" | "siray" | "runware" | "fal" | "kie";
  fallbackModel?: string;
  finalFallbackProvider?:
    | "cloudflare"
    | "replicate"
    | "grsai"
    | "evolink"
    | "siray"
    | "runware"
    | "fal"
    | "kie";
  finalFallbackModel?: string;
  ultimateFallbackProvider?:
    | "cloudflare"
    | "replicate"
    | "grsai"
    | "evolink"
    | "siray"
    | "runware"
    | "fal"
    | "kie";
  ultimateFallbackModel?: string;
  enhanced?: boolean;
  complexPrompt?: boolean;
  paidUser?: boolean;
}

export interface ImageProviderAttemptEvent {
  attemptNo: number;
  role: "primary" | "retry" | "fallback";
  provider: "gatehub" | "wavespeed" | "cloudflare" | "grsai" | "kie" | "replicate" | "evolink" | "siray" | "runware" | "fal";
  model?: string;
  externalTaskId?: string;
  failedExternalTaskId?: string;
  activeExternalTaskId?: string;
  event: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "unknown";
  outcome?: "accepted" | "rejected" | "unknown";
  trigger:
    | "user_request"
    | "provider_transient_failure"
    | "primary_retries_exhausted"
    | "provider_outcome_unknown"
    | "provider_configuration_failure"
    | "provider_poll"
    | "provider_response"
    | "provider_webhook"
    | "processing_timeout"
    | "refund_reconciliation";
  source: "submission" | "polling" | "webhook" | "finalizer" | "reconciler";
  errorCode?: string;
  errorMessage?: string;
  occurredAt: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface ImageGenerationBatch {
  uuid: string;
  user_uuid: string;
  prompt: string;
  mode: string;
  aspect_ratio?: string;
  output_count: number;
  created_at: string;
  updated_at: string;
}
