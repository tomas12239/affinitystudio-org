-- Fast GRS-AI -> KIE policy:
-- * only one explicit create rejection may retry GRS-AI;
-- * an accepted GRS-AI task never creates another GRS-AI task.
-- Existing retry_count=2 history is retained for diagnostics.

CREATE OR REPLACE FUNCTION public.dreaminai_claim_grsai_image_retry(
  p_generation_uuid text,
  p_failed_external_task_id text,
  p_expected_attempt_no integer,
  p_expected_retry_count integer,
  p_event jsonb
)
RETURNS SETOF public.dreaminai_image_generations
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.dreaminai_image_generations AS generation
  SET
    grsai_retry_count = generation.grsai_retry_count + 1,
    grsai_retry_claimed_at = now(),
    active_attempt_no = generation.active_attempt_no + 1,
    active_attempt_started_at = now(),
    active_external_task_id = NULL,
    provider_last_state = 'starting',
    provider_next_poll_at = NULL,
    provider_poll_failures = 0,
    provider_attempts =
      COALESCE(generation.provider_attempts, '[]'::jsonb) || jsonb_build_array(p_event)
  WHERE generation.uuid = p_generation_uuid
    AND generation.status = 'processing'
    AND COALESCE(generation.actual_provider, generation.provider) = 'grsai'
    AND generation.fallback_status = 'none'
    AND generation.grsai_retry_count = p_expected_retry_count
    AND generation.grsai_retry_count < 1
    AND generation.active_attempt_no = p_expected_attempt_no
    -- Only a create-stage failure has no external task id and may retry GRS-AI.
    AND p_failed_external_task_id IS NULL
    AND generation.active_external_task_id IS NULL
    AND (
      generation.grsai_retry_claimed_at IS NULL
      OR generation.grsai_retry_claimed_at < now() - interval '2 minutes'
    )
  RETURNING generation.*;
END;
$$;

CREATE OR REPLACE FUNCTION public.dreaminai_claim_image_provider_fallback(
  p_generation_uuid text,
  p_failed_external_task_id text,
  p_expected_attempt_no integer,
  p_expected_retry_count integer,
  p_actual_model text,
  p_reason text,
  p_allow_early boolean,
  p_event jsonb
)
RETURNS SETOF public.dreaminai_image_generations
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.dreaminai_image_generations AS generation
  SET
    actual_provider = 'kie',
    actual_model = p_actual_model,
    active_attempt_no = generation.active_attempt_no + 1,
    active_attempt_started_at = now(),
    active_external_task_id = NULL,
    kie_task_id = NULL,
    grsai_retry_claimed_at = NULL,
    fallback_status = 'starting',
    fallback_started_at = now(),
    fallback_reason = left(p_reason, 1000),
    provider_last_state = 'starting',
    provider_next_poll_at = NULL,
    provider_poll_failures = 0,
    provider_attempts =
      COALESCE(generation.provider_attempts, '[]'::jsonb) || jsonb_build_array(p_event)
  WHERE generation.uuid = p_generation_uuid
    AND generation.status = 'processing'
    AND COALESCE(generation.actual_provider, generation.provider) = 'grsai'
    AND generation.fallback_status = 'none'
    AND generation.grsai_retry_count = p_expected_retry_count
    AND (generation.grsai_retry_count = 1 OR p_allow_early)
    AND generation.active_attempt_no = p_expected_attempt_no
    AND (
      (p_failed_external_task_id IS NULL AND generation.active_external_task_id IS NULL)
      OR generation.active_external_task_id = p_failed_external_task_id
    )
  RETURNING generation.*;
END;
$$;
