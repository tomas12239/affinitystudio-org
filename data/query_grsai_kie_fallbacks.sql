-- Operational view: every GRS-AI request that switched to KIE.
-- Detailed, append-only attempt history remains in provider_attempts.
SELECT
  uuid AS generation_id,
  created_at,
  status,
  provider AS requested_provider,
  actual_provider,
  actual_model,
  grsai_retry_count,
  fallback_status,
  fallback_reason,
  fallback_started_at,
  provider_last_state,
  refund_status
FROM public.dreaminai_image_generations
WHERE fallback_started_at IS NOT NULL
ORDER BY fallback_started_at DESC;
