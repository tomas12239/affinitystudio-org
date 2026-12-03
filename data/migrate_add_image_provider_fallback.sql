-- GRS-AI primary -> KIE image fallback state.
-- One local image_generations row owns every provider attempt.
-- This migration does not install a Cron job or any scheduled worker.

ALTER TABLE public.dreaminai_image_generations
  ADD COLUMN IF NOT EXISTS actual_provider character varying,
  ADD COLUMN IF NOT EXISTS actual_model character varying,
  ADD COLUMN IF NOT EXISTS active_external_task_id character varying,
  ADD COLUMN IF NOT EXISTS active_attempt_no integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS active_attempt_started_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS grsai_retry_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS grsai_retry_claimed_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS fallback_status character varying NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS fallback_started_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS fallback_reason text,
  ADD COLUMN IF NOT EXISTS provider_attempts jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS request_params jsonb,
  ADD COLUMN IF NOT EXISTS provider_last_polled_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS provider_next_poll_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS provider_poll_failures integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provider_last_state character varying,
  ADD COLUMN IF NOT EXISTS refund_status character varying NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS refund_attempted_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS refund_error text,
  ADD COLUMN IF NOT EXISTS provider_error_details jsonb;

UPDATE public.dreaminai_image_generations
SET
  actual_provider = COALESCE(actual_provider, provider),
  actual_model = COALESCE(actual_model, model),
  active_external_task_id = COALESCE(
    active_external_task_id,
    CASE
      WHEN COALESCE(actual_provider, provider) = 'kie' THEN kie_task_id
      WHEN COALESCE(actual_provider, provider) = 'grsai' THEN grsai_task_id
      WHEN COALESCE(actual_provider, provider) = 'evolink' THEN evolink_task_id
      WHEN COALESCE(actual_provider, provider) = 'replicate' THEN replicate_task_id
      ELSE COALESCE(kie_task_id, grsai_task_id, evolink_task_id, replicate_task_id)
    END
  ),
  active_attempt_started_at = COALESCE(active_attempt_started_at, updated_at, created_at)
WHERE actual_provider IS NULL
   OR actual_model IS NULL
   OR active_attempt_started_at IS NULL
   OR (
     status = 'processing'
     AND active_external_task_id IS NULL
     AND COALESCE(kie_task_id, grsai_task_id, evolink_task_id, replicate_task_id) IS NOT NULL
   );

-- Preserve retries that happened before the structured counter existed.
UPDATE public.dreaminai_image_generations
SET grsai_retry_count = GREATEST(
  grsai_retry_count,
  LEAST(
    2,
    COALESCE(
      NULLIF(substring(error_message FROM '\[grsai_retry_count=([0-9]+)\]'), '')::integer,
      0
    )
  )
)
WHERE error_message ~ '\[grsai_retry_count=[0-9]+\]';

-- Historical failed rows are not automatically refunded. Only an existing
-- refund ledger id proves that a refund already happened.
UPDATE public.dreaminai_image_generations
SET refund_status = 'succeeded'
WHERE refund_trans_no IS NOT NULL
  AND refund_trans_no <> '';

ALTER TABLE public.dreaminai_image_generations
  DROP CONSTRAINT IF EXISTS dreaminai_image_generations_grsai_retry_count_check;
ALTER TABLE public.dreaminai_image_generations
  ADD CONSTRAINT dreaminai_image_generations_grsai_retry_count_check
  CHECK (grsai_retry_count BETWEEN 0 AND 2);

ALTER TABLE public.dreaminai_image_generations
  DROP CONSTRAINT IF EXISTS dreaminai_image_generations_fallback_status_check;
ALTER TABLE public.dreaminai_image_generations
  ADD CONSTRAINT dreaminai_image_generations_fallback_status_check
  CHECK (fallback_status IN ('none', 'starting', 'processing', 'succeeded', 'exhausted'));

ALTER TABLE public.dreaminai_image_generations
  DROP CONSTRAINT IF EXISTS dreaminai_image_generations_refund_status_check;
ALTER TABLE public.dreaminai_image_generations
  ADD CONSTRAINT dreaminai_image_generations_refund_status_check
  CHECK (refund_status IN ('none', 'pending', 'succeeded', 'failed'));

ALTER TABLE public.dreaminai_image_generations
  DROP CONSTRAINT IF EXISTS dreaminai_image_generations_provider_poll_failures_check;
ALTER TABLE public.dreaminai_image_generations
  ADD CONSTRAINT dreaminai_image_generations_provider_poll_failures_check
  CHECK (provider_poll_failures >= 0);

CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_active_external_task_id
  ON public.dreaminai_image_generations(active_external_task_id);
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_actual_provider_status
  ON public.dreaminai_image_generations(actual_provider, status);
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_fallback_status
  ON public.dreaminai_image_generations(fallback_status)
  WHERE status = 'processing';
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_provider_attempts
  ON public.dreaminai_image_generations USING gin(provider_attempts);
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_provider_poll_due
  ON public.dreaminai_image_generations(provider_next_poll_at, active_attempt_started_at)
  WHERE status = 'processing';
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_refund_reconcile
  ON public.dreaminai_image_generations(refund_status, refund_attempted_at)
  WHERE status = 'failed' AND refund_status IN ('pending', 'failed');

CREATE OR REPLACE FUNCTION public.dreaminai_append_image_provider_attempt_event(
  p_generation_uuid text,
  p_event jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  UPDATE public.dreaminai_image_generations
  SET provider_attempts =
    COALESCE(provider_attempts, '[]'::jsonb) || jsonb_build_array(p_event)
  WHERE uuid = p_generation_uuid;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.dreaminai_find_image_generation_by_external_task_id(
  p_external_task_id text
)
RETURNS SETOF public.dreaminai_image_generations
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT generation.*
  FROM public.dreaminai_image_generations AS generation
  WHERE generation.active_external_task_id = p_external_task_id
     OR generation.kie_task_id = p_external_task_id
     OR generation.grsai_task_id = p_external_task_id
     OR COALESCE(generation.provider_attempts, '[]'::jsonb) @>
        jsonb_build_array(jsonb_build_object('externalTaskId', p_external_task_id))
  ORDER BY generation.updated_at DESC
  LIMIT 1;
$$;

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
    AND (
      (p_failed_external_task_id IS NULL AND generation.active_external_task_id IS NULL)
      OR generation.active_external_task_id = p_failed_external_task_id
    )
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

CREATE OR REPLACE FUNCTION public.dreaminai_claim_image_provider_poll(
  p_generation_uuid text,
  p_attempt_no integer,
  p_external_task_id text,
  p_lease_until timestamp with time zone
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
    provider_last_polled_at = now(),
    provider_next_poll_at = p_lease_until
  WHERE generation.uuid = p_generation_uuid
    AND generation.status = 'processing'
    AND generation.active_attempt_no = p_attempt_no
    AND generation.active_external_task_id = p_external_task_id
    AND (
      generation.provider_next_poll_at IS NULL
      OR generation.provider_next_poll_at <= now()
    )
  RETURNING generation.*;
END;
$$;

REVOKE ALL ON FUNCTION public.dreaminai_append_image_provider_attempt_event(text, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dreaminai_find_image_generation_by_external_task_id(text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dreaminai_claim_grsai_image_retry(text, text, integer, integer, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dreaminai_claim_image_provider_fallback(text, text, integer, integer, text, text, boolean, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dreaminai_claim_image_provider_poll(text, integer, text, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.dreaminai_append_image_provider_attempt_event(text, jsonb)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.dreaminai_find_image_generation_by_external_task_id(text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.dreaminai_claim_grsai_image_retry(text, text, integer, integer, jsonb)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.dreaminai_claim_image_provider_fallback(text, text, integer, integer, text, text, boolean, jsonb)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.dreaminai_claim_image_provider_poll(text, integer, text, timestamp with time zone)
  TO service_role;
