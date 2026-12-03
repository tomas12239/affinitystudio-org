-- Seed Imagine production image-generation runtime migration.
-- Target project: ltkqqsablkvzibygktvb
-- Target prefix: seedance2_
--
-- Safety properties:
-- - additive and idempotent
-- - does not delete, rename, or rewrite existing user/order/credit rows
-- - does not backfill or change historical image-generation values
-- - aborts the whole transaction on any error

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

CREATE TABLE IF NOT EXISTS public.seedance2_image_generation_batches (
  id serial PRIMARY KEY,
  uuid character varying(255) NOT NULL UNIQUE,
  user_uuid character varying(255) NOT NULL,
  prompt text NOT NULL,
  mode character varying(50) NOT NULL DEFAULT '',
  aspect_ratio character varying(50),
  output_count smallint NOT NULL CHECK (output_count BETWEEN 2 AND 10),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

ALTER TABLE public.seedance2_image_generations
  ADD COLUMN IF NOT EXISTS grsai_task_id character varying(255),
  ADD COLUMN IF NOT EXISTS grsai_original_url text,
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
  ADD COLUMN IF NOT EXISTS provider_error_details jsonb,
  ADD COLUMN IF NOT EXISTS batch_id character varying(255),
  ADD COLUMN IF NOT EXISTS batch_index smallint,
  ADD COLUMN IF NOT EXISTS credit_trans_no character varying(255),
  ADD COLUMN IF NOT EXISTS refund_trans_no character varying(255),
  ADD COLUMN IF NOT EXISTS provider_error_code character varying(255),
  ADD COLUMN IF NOT EXISTS provider_error_message text,
  ADD COLUMN IF NOT EXISTS provider_error_stage character varying(255),
  ADD COLUMN IF NOT EXISTS provider_error_at timestamp with time zone;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'seedance2_image_generations_batch_id_fkey'
      AND conrelid = 'public.seedance2_image_generations'::regclass
  ) THEN
    ALTER TABLE public.seedance2_image_generations
      ADD CONSTRAINT seedance2_image_generations_batch_id_fkey
      FOREIGN KEY (batch_id)
      REFERENCES public.seedance2_image_generation_batches(uuid)
      ON DELETE SET NULL;
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'seedance2_image_generations_grsai_retry_count_check'
      AND conrelid = 'public.seedance2_image_generations'::regclass
  ) THEN
    ALTER TABLE public.seedance2_image_generations
      ADD CONSTRAINT seedance2_image_generations_grsai_retry_count_check
      CHECK (grsai_retry_count BETWEEN 0 AND 2);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'seedance2_image_generations_fallback_status_check'
      AND conrelid = 'public.seedance2_image_generations'::regclass
  ) THEN
    ALTER TABLE public.seedance2_image_generations
      ADD CONSTRAINT seedance2_image_generations_fallback_status_check
      CHECK (fallback_status IN ('none', 'starting', 'processing', 'succeeded', 'exhausted'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'seedance2_image_generations_refund_status_check'
      AND conrelid = 'public.seedance2_image_generations'::regclass
  ) THEN
    ALTER TABLE public.seedance2_image_generations
      ADD CONSTRAINT seedance2_image_generations_refund_status_check
      CHECK (refund_status IN ('none', 'pending', 'succeeded', 'failed'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'seedance2_image_generations_provider_poll_failures_check'
      AND conrelid = 'public.seedance2_image_generations'::regclass
  ) THEN
    ALTER TABLE public.seedance2_image_generations
      ADD CONSTRAINT seedance2_image_generations_provider_poll_failures_check
      CHECK (provider_poll_failures >= 0);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_seedance2_image_generations_grsai_task_id
  ON public.seedance2_image_generations(grsai_task_id);
CREATE INDEX IF NOT EXISTS idx_seedance2_image_generations_active_external_task_id
  ON public.seedance2_image_generations(active_external_task_id);
CREATE INDEX IF NOT EXISTS idx_seedance2_image_generations_actual_provider_status
  ON public.seedance2_image_generations(actual_provider, status);
CREATE INDEX IF NOT EXISTS idx_seedance2_image_generations_fallback_status
  ON public.seedance2_image_generations(fallback_status)
  WHERE status = 'processing';
CREATE INDEX IF NOT EXISTS idx_seedance2_image_generations_provider_attempts
  ON public.seedance2_image_generations USING gin(provider_attempts);
CREATE INDEX IF NOT EXISTS idx_seedance2_image_generations_provider_poll_due
  ON public.seedance2_image_generations(provider_next_poll_at, active_attempt_started_at)
  WHERE status = 'processing';
CREATE INDEX IF NOT EXISTS idx_seedance2_image_generations_refund_reconcile
  ON public.seedance2_image_generations(refund_status, refund_attempted_at)
  WHERE status = 'failed' AND refund_status IN ('pending', 'failed');
CREATE INDEX IF NOT EXISTS idx_seedance2_image_generations_batch_id
  ON public.seedance2_image_generations(batch_id);
CREATE INDEX IF NOT EXISTS idx_seedance2_image_generations_credit_trans_no
  ON public.seedance2_image_generations(credit_trans_no);
CREATE INDEX IF NOT EXISTS idx_seedance2_image_generations_refund_trans_no
  ON public.seedance2_image_generations(refund_trans_no);
CREATE INDEX IF NOT EXISTS idx_seedance2_image_generations_provider_error_at
  ON public.seedance2_image_generations(provider_error_at);
CREATE INDEX IF NOT EXISTS idx_seedance2_image_generation_batches_user_created
  ON public.seedance2_image_generation_batches(user_uuid, created_at DESC);

CREATE OR REPLACE FUNCTION public.seedance2_consume_generation_credit(
  p_user_uuid text,
  p_trans_no text,
  p_credits integer,
  p_expired_at timestamp with time zone
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  available integer;
BEGIN
  IF p_credits IS NULL OR p_credits <= 0 THEN
    RAISE EXCEPTION 'invalid_credit_amount';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_user_uuid));

  IF EXISTS (
    SELECT 1
    FROM public.seedance2_credits
    WHERE trans_no = p_trans_no
  ) THEN
    RETURN true;
  END IF;

  SELECT COALESCE(SUM(credits), 0)
  INTO available
  FROM public.seedance2_credits
  WHERE user_uuid = p_user_uuid
    AND expired_at >= now();

  IF available < p_credits THEN
    RETURN false;
  END IF;

  INSERT INTO public.seedance2_credits
    (trans_no, created_at, user_uuid, trans_type, credits, order_no, expired_at)
  VALUES
    (p_trans_no, now(), p_user_uuid, 'generate', -p_credits, '', p_expired_at);

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.seedance2_append_image_provider_attempt_event(
  p_generation_uuid text,
  p_event jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  UPDATE public.seedance2_image_generations
  SET provider_attempts =
    COALESCE(provider_attempts, '[]'::jsonb) || jsonb_build_array(p_event)
  WHERE uuid = p_generation_uuid;

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.seedance2_find_image_generation_by_external_task_id(
  p_external_task_id text
)
RETURNS SETOF public.seedance2_image_generations
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT generation.*
  FROM public.seedance2_image_generations AS generation
  WHERE generation.active_external_task_id = p_external_task_id
     OR generation.kie_task_id = p_external_task_id
     OR generation.grsai_task_id = p_external_task_id
     OR COALESCE(generation.provider_attempts, '[]'::jsonb) @>
        jsonb_build_array(jsonb_build_object('externalTaskId', p_external_task_id))
  ORDER BY generation.updated_at DESC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.seedance2_claim_grsai_image_retry(
  p_generation_uuid text,
  p_failed_external_task_id text,
  p_expected_attempt_no integer,
  p_expected_retry_count integer,
  p_event jsonb
)
RETURNS SETOF public.seedance2_image_generations
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.seedance2_image_generations AS generation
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

CREATE OR REPLACE FUNCTION public.seedance2_claim_image_provider_fallback(
  p_generation_uuid text,
  p_failed_external_task_id text,
  p_expected_attempt_no integer,
  p_expected_retry_count integer,
  p_actual_model text,
  p_reason text,
  p_allow_early boolean,
  p_event jsonb
)
RETURNS SETOF public.seedance2_image_generations
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.seedance2_image_generations AS generation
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

CREATE OR REPLACE FUNCTION public.seedance2_claim_image_provider_poll(
  p_generation_uuid text,
  p_attempt_no integer,
  p_external_task_id text,
  p_lease_until timestamp with time zone
)
RETURNS SETOF public.seedance2_image_generations
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.seedance2_image_generations AS generation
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

REVOKE ALL ON FUNCTION public.seedance2_consume_generation_credit(text, text, integer, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.seedance2_append_image_provider_attempt_event(text, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.seedance2_find_image_generation_by_external_task_id(text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.seedance2_claim_grsai_image_retry(text, text, integer, integer, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.seedance2_claim_image_provider_fallback(text, text, integer, integer, text, text, boolean, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.seedance2_claim_image_provider_poll(text, integer, text, timestamp with time zone)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.seedance2_consume_generation_credit(text, text, integer, timestamp with time zone)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.seedance2_append_image_provider_attempt_event(text, jsonb)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.seedance2_find_image_generation_by_external_task_id(text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.seedance2_claim_grsai_image_retry(text, text, integer, integer, jsonb)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.seedance2_claim_image_provider_fallback(text, text, integer, integer, text, text, boolean, jsonb)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.seedance2_claim_image_provider_poll(text, integer, text, timestamp with time zone)
  TO service_role;

COMMENT ON TABLE public.seedance2_image_generation_batches IS
  'Batch parent records; per-image provider state, errors, and credit ledger ids remain on image_generations.';

NOTIFY pgrst, 'reload schema';

COMMIT;
