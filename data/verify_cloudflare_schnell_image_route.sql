-- Read-only verification for the Cloudflare -> Replicate FLUX -> Replicate SDXL route.
-- Run manually in Supabase SQL Editor after a test generation.
select
  uuid,
  user_uuid,
  status,
  provider,
  model,
  actual_provider,
  actual_model,
  active_attempt_no,
  active_external_task_id,
  request_params ->> 'routeKey' as route_key,
  request_params ->> 'primaryProvider' as primary_provider,
  request_params ->> 'primaryModel' as primary_model,
  request_params ->> 'fallbackProvider' as fallback_provider,
  request_params ->> 'fallbackModel' as fallback_model,
  request_params ->> 'finalFallbackProvider' as final_fallback_provider,
  request_params ->> 'finalFallbackModel' as final_fallback_model,
  provider_error_details ->> 'routeStageIndex' as route_stage_index,
  provider_error_details ->> 'routeStageAttemptNo' as route_stage_attempt_no,
  fallback_status,
  fallback_reason,
  provider_error_code,
  provider_error_stage,
  provider_attempts,
  refund_status,
  refund_trans_no,
  created_at,
  updated_at
from image_generations
where request_params ->> 'runtime' = 'image-router-v1'
  and request_params ->> 'primaryProvider' = 'cloudflare'
order by created_at desc
limit 50;
