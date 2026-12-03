-- ============================================================================
-- dreamina ai Database Schema
-- Table Prefix: dreaminai_
-- Based on docs/128.md with prefix replaced
-- ============================================================================

-- ============================================================================
-- 1. CREATE SEQUENCES
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'dreaminai_affiliates_id_seq' AND relkind = 'S') THEN
    CREATE SEQUENCE public.dreaminai_affiliates_id_seq;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'dreaminai_apikeys_id_seq' AND relkind = 'S') THEN
    CREATE SEQUENCE public.dreaminai_apikeys_id_seq;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'dreaminai_credit_rules_id_seq' AND relkind = 'S') THEN
    CREATE SEQUENCE public.dreaminai_credit_rules_id_seq;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'dreaminai_credits_id_seq' AND relkind = 'S') THEN
    CREATE SEQUENCE public.dreaminai_credits_id_seq;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'dreaminai_feedbacks_id_seq' AND relkind = 'S') THEN
    CREATE SEQUENCE public.dreaminai_feedbacks_id_seq;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'dreaminai_image_generations_id_seq' AND relkind = 'S') THEN
    CREATE SEQUENCE public.dreaminai_image_generations_id_seq;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'dreaminai_orders_id_seq' AND relkind = 'S') THEN
    CREATE SEQUENCE public.dreaminai_orders_id_seq;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'dreaminai_posts_id_seq' AND relkind = 'S') THEN
    CREATE SEQUENCE public.dreaminai_posts_id_seq;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE relname = 'dreaminai_users_id_seq' AND relkind = 'S') THEN
    CREATE SEQUENCE public.dreaminai_users_id_seq;
  END IF;
END $$;

-- ============================================================================
-- 2. dreaminai_affiliates
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dreaminai_affiliates (
  id integer NOT NULL DEFAULT nextval('dreaminai_affiliates_id_seq'::regclass),
  user_uuid character varying NOT NULL,
  created_at timestamp with time zone,
  status character varying NOT NULL DEFAULT ''::character varying,
  invited_by character varying NOT NULL,
  paid_order_no character varying NOT NULL DEFAULT ''::character varying,
  paid_amount integer NOT NULL DEFAULT 0,
  reward_percent integer NOT NULL DEFAULT 0,
  reward_amount integer NOT NULL DEFAULT 0,
  CONSTRAINT dreaminai_affiliates_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 3. dreaminai_apikeys
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dreaminai_apikeys (
  id integer NOT NULL DEFAULT nextval('dreaminai_apikeys_id_seq'::regclass),
  api_key character varying NOT NULL UNIQUE,
  title character varying,
  user_uuid character varying NOT NULL,
  created_at timestamp with time zone,
  status character varying,
  CONSTRAINT dreaminai_apikeys_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 4. dreaminai_credit_rules
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dreaminai_credit_rules (
  id integer NOT NULL DEFAULT nextval('dreaminai_credit_rules_id_seq'::regclass),
  rule_type character varying NOT NULL,
  resolution character varying,
  duration character varying,
  model_type character varying,
  quality character varying DEFAULT 'standard'::character varying,
  credits_consumed integer NOT NULL,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  generation_type character varying NOT NULL DEFAULT 'image_to_video'::character varying,
  CONSTRAINT dreaminai_credit_rules_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 5. dreaminai_credits
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dreaminai_credits (
  id integer NOT NULL DEFAULT nextval('dreaminai_credits_id_seq'::regclass),
  trans_no character varying NOT NULL UNIQUE,
  created_at timestamp with time zone,
  user_uuid character varying NOT NULL,
  trans_type character varying NOT NULL,
  credits integer NOT NULL,
  order_no character varying,
  expired_at timestamp with time zone,
  CONSTRAINT dreaminai_credits_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 6. dreaminai_feedbacks
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dreaminai_feedbacks (
  id integer NOT NULL DEFAULT nextval('dreaminai_feedbacks_id_seq'::regclass),
  created_at timestamp with time zone,
  status character varying,
  user_uuid character varying,
  content text,
  rating integer,
  CONSTRAINT dreaminai_feedbacks_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 7. dreaminai_image_generations
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dreaminai_image_generations (
  id integer NOT NULL DEFAULT nextval('dreaminai_image_generations_id_seq'::regclass),
  uuid character varying NOT NULL UNIQUE,
  user_uuid character varying NOT NULL,
  original_image_url character varying,
  generated_image_url character varying,
  theme character varying NOT NULL,
  elements text,
  status character varying NOT NULL,
  credits_used integer NOT NULL,
  replicate_prediction_id character varying,
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  kie_task_id character varying,
  kie_original_url text,
  grsai_task_id character varying,
  grsai_original_url text,
  r2_url text,
  provider character varying,
  model character varying,
  actual_provider character varying,
  actual_model character varying,
  active_external_task_id character varying,
  active_attempt_no integer NOT NULL DEFAULT 1,
  active_attempt_started_at timestamp with time zone,
  grsai_retry_count integer NOT NULL DEFAULT 0,
  grsai_retry_claimed_at timestamp with time zone,
  fallback_status character varying NOT NULL DEFAULT 'none',
  fallback_started_at timestamp with time zone,
  fallback_reason text,
  provider_attempts jsonb NOT NULL DEFAULT '[]'::jsonb,
  request_params jsonb,
  provider_last_polled_at timestamp with time zone,
  provider_next_poll_at timestamp with time zone,
  provider_poll_failures integer NOT NULL DEFAULT 0,
  provider_last_state character varying,
  refund_status character varying NOT NULL DEFAULT 'none',
  refund_attempted_at timestamp with time zone,
  refund_error text,
  provider_error_details jsonb,
  error_message text,
  cost_time integer,
  evolink_task_id character varying,
  evolink_original_url text,
  replicate_task_id character varying,
  batch_id character varying,
  batch_index smallint,
  credit_trans_no character varying,
  refund_trans_no character varying,
  provider_error_code character varying,
  provider_error_message text,
  provider_error_stage character varying,
  provider_error_at timestamp with time zone,
  CONSTRAINT dreaminai_image_generations_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 7a. dreaminai_image_generation_batches
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dreaminai_image_generation_batches (
  id serial PRIMARY KEY,
  uuid character varying NOT NULL UNIQUE,
  user_uuid character varying NOT NULL,
  prompt text NOT NULL,
  mode character varying NOT NULL DEFAULT '',
  aspect_ratio character varying,
  output_count smallint NOT NULL CHECK (output_count BETWEEN 2 AND 10),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'dreaminai_image_generations_batch_id_fkey'
  ) THEN
    ALTER TABLE public.dreaminai_image_generations
      ADD CONSTRAINT dreaminai_image_generations_batch_id_fkey
      FOREIGN KEY (batch_id)
      REFERENCES public.dreaminai_image_generation_batches(uuid)
      ON DELETE SET NULL;
  END IF;
END $$;

-- ============================================================================
-- 8. dreaminai_orders
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dreaminai_orders (
  id integer NOT NULL DEFAULT nextval('dreaminai_orders_id_seq'::regclass),
  order_no character varying NOT NULL UNIQUE,
  created_at timestamp with time zone,
  user_uuid character varying NOT NULL DEFAULT ''::character varying,
  user_email character varying NOT NULL DEFAULT ''::character varying,
  amount integer NOT NULL,
  interval character varying,
  expired_at timestamp with time zone,
  status character varying NOT NULL,
  stripe_session_id character varying,
  credits integer NOT NULL,
  currency character varying,
  sub_id character varying,
  sub_interval_count integer,
  sub_cycle_anchor integer,
  sub_period_end integer,
  sub_period_start integer,
  sub_times integer,
  product_id character varying,
  product_name character varying,
  valid_months integer,
  order_detail text,
  paid_at timestamp with time zone,
  paid_email character varying,
  paid_detail text,
  utm_source character varying,
  utm_medium character varying,
  utm_campaign character varying,
  utm_term character varying,
  utm_content character varying,
  device_type character varying,
  device_os character varying,
  device_browser character varying,
  device_model character varying,
  screen_resolution character varying,
  CONSTRAINT dreaminai_orders_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 9. dreaminai_posts
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dreaminai_posts (
  id integer NOT NULL DEFAULT nextval('dreaminai_posts_id_seq'::regclass),
  uuid character varying NOT NULL UNIQUE,
  slug character varying,
  title character varying,
  description text,
  content text,
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  status character varying,
  cover_url character varying,
  author_name character varying,
  author_avatar_url character varying,
  locale character varying,
  CONSTRAINT dreaminai_posts_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 10. dreaminai_users
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dreaminai_users (
  id integer NOT NULL DEFAULT nextval('dreaminai_users_id_seq'::regclass),
  uuid character varying NOT NULL UNIQUE,
  email character varying NOT NULL,
  created_at timestamp with time zone,
  nickname character varying,
  avatar_url character varying,
  locale character varying,
  signin_type character varying,
  signin_ip character varying,
  signin_provider character varying,
  signin_openid character varying,
  invite_code character varying NOT NULL DEFAULT ''::character varying,
  updated_at timestamp with time zone,
  invited_by character varying NOT NULL DEFAULT ''::character varying,
  is_affiliate boolean NOT NULL DEFAULT false,
  utm_source character varying,
  country_code character varying,
  country_name character varying,
  utm_medium character varying,
  utm_campaign character varying,
  utm_term character varying,
  utm_content character varying,
  device_type character varying,
  device_os character varying,
  device_browser character varying,
  device_model character varying,
  screen_resolution character varying,
  hashed_password text,
  email_verified_at timestamp with time zone,
  CONSTRAINT dreaminai_users_pkey PRIMARY KEY (id)
);

-- ============================================================================
-- 11. dreaminai_video_tasks
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.dreaminai_video_tasks (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_uuid character varying NOT NULL,
  status character varying DEFAULT 'pending'::character varying CHECK (status::text = ANY (ARRAY['pending'::character varying::text, 'processing'::character varying::text, 'completed'::character varying::text, 'failed'::character varying::text, 'canceled'::character varying::text])),
  input_image_url text,
  output_video_url text,
  prompt text,
  replicate_task_id character varying,
  kie_task_id character varying,
  evolink_task_id character varying,
  error_message text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  generated_video_url text,
  requested_model_id character varying,
  model_type character varying,
  credits_used integer DEFAULT 1,
  generation_type character varying NOT NULL DEFAULT 'image_to_video'::character varying,
  resolution character varying NOT NULL DEFAULT '720p'::character varying,
  duration character varying NOT NULL DEFAULT '5s'::character varying,
  quality character varying DEFAULT 'standard'::character varying,
  priority integer DEFAULT 0,
  provider character varying,
  cost_time integer,
  CONSTRAINT dreaminai_video_tasks_pkey PRIMARY KEY (id),
  CONSTRAINT dreaminai_video_tasks_user_uuid_fkey FOREIGN KEY (user_uuid) REFERENCES public.dreaminai_users(uuid)
);

-- ============================================================================
-- 12. INSERT CREDIT RULES
-- ============================================================================
INSERT INTO dreaminai_credit_rules (rule_type, resolution, duration, model_type, quality, credits_consumed, generation_type) VALUES
('video_generation', '720p', '5s', 'wan-video/wan-2.2-i2v-fast', 'standard', 80, 'image_to_video'),
('video_generation', '720p', '5s', 'wan-video/wan-2.2-t2v-fast', 'standard', 80, 'text_to_video'),
('video_generation', '720p', '5s', 'wan-video/wan-2.2-i2v-fast', 'standard', 80, 'photo_to_video'),
('video_generation', '1080p', '5s', 'bytedance/seedance-1-lite', 'standard', 160, 'text_to_video'),
('video_generation', '1080p', '10s', 'bytedance/seedance-1-lite', 'standard', 320, 'text_to_video'),
('video_generation', '1080p', '5s', 'bytedance/seedance-1-lite', 'standard', 160, 'image_to_video'),
('video_generation', '1080p', '10s', 'bytedance/seedance-1-lite', 'standard', 320, 'image_to_video'),
('video_generation', '1080p', '5s', 'bytedance/seedance-1-lite', 'standard', 160, 'photo_to_video'),
('video_generation', '1080p', '10s', 'bytedance/seedance-1-lite', 'standard', 320, 'photo_to_video'),
('video_generation', '720p', '10s', 'bytedance/seedance-1-lite', 'standard', 160, 'text_to_video'),
('video_generation', '720p', '10s', 'bytedance/seedance-1-lite', 'standard', 160, 'image_to_video'),
('video_generation', '720p', '10s', 'bytedance/seedance-1-lite', 'standard', 160, 'photo_to_video')
ON CONFLICT DO NOTHING;

-- ============================================================================
-- 13. GRSAI image generation fields
-- ============================================================================
ALTER TABLE public.dreaminai_image_generations
  ADD COLUMN IF NOT EXISTS grsai_task_id character varying(255),
  ADD COLUMN IF NOT EXISTS grsai_original_url text;

CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_grsai_task_id
  ON public.dreaminai_image_generations(grsai_task_id);

-- ============================================================================
-- 14. Batch image generation indexes and atomic credit reservation
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_batch_id
  ON public.dreaminai_image_generations(batch_id);
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_credit_trans_no
  ON public.dreaminai_image_generations(credit_trans_no);
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_refund_trans_no
  ON public.dreaminai_image_generations(refund_trans_no);
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generation_batches_user_created
  ON public.dreaminai_image_generation_batches(user_uuid, created_at DESC);

CREATE OR REPLACE FUNCTION public.dreaminai_consume_generation_credit(
  p_user_uuid text,
  p_trans_no text,
  p_credits integer,
  p_expired_at timestamp with time zone
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  available integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_user_uuid));

  IF EXISTS (
    SELECT 1 FROM public.dreaminai_credits WHERE trans_no = p_trans_no
  ) THEN
    RETURN true;
  END IF;

  SELECT COALESCE(SUM(credits), 0)
    INTO available
  FROM public.dreaminai_credits
  WHERE user_uuid = p_user_uuid
    AND expired_at >= now();

  IF available < p_credits THEN
    RETURN false;
  END IF;

  INSERT INTO public.dreaminai_credits
    (trans_no, created_at, user_uuid, trans_type, credits, order_no, expired_at)
  VALUES
    (p_trans_no, now(), p_user_uuid, 'generate', -p_credits, '', p_expired_at);

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.dreaminai_consume_generation_credit(text, text, integer, timestamp with time zone) FROM public;
GRANT EXECUTE ON FUNCTION public.dreaminai_consume_generation_credit(text, text, integer, timestamp with time zone) TO service_role;

COMMENT ON TABLE public.dreaminai_image_generation_batches IS
  'Batch parent records; per-image provider state, errors, and credit ledger ids remain on image_generations.';

-- ============================================================================
-- 15. Image provider retry/fallback state (frontend GET driven; no Cron)
-- ============================================================================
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
) RETURNS boolean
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
) RETURNS SETOF public.dreaminai_image_generations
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
) RETURNS SETOF public.dreaminai_image_generations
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
) RETURNS SETOF public.dreaminai_image_generations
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
) RETURNS SETOF public.dreaminai_image_generations
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.dreaminai_image_generations AS generation
  SET provider_last_polled_at = now(), provider_next_poll_at = p_lease_until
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

REVOKE ALL ON FUNCTION public.dreaminai_append_image_provider_attempt_event(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dreaminai_find_image_generation_by_external_task_id(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dreaminai_claim_grsai_image_retry(text, text, integer, integer, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dreaminai_claim_image_provider_fallback(text, text, integer, integer, text, text, boolean, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.dreaminai_claim_image_provider_poll(text, integer, text, timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dreaminai_append_image_provider_attempt_event(text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.dreaminai_find_image_generation_by_external_task_id(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.dreaminai_claim_grsai_image_retry(text, text, integer, integer, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.dreaminai_claim_image_provider_fallback(text, text, integer, integer, text, text, boolean, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.dreaminai_claim_image_provider_poll(text, integer, text, timestamp with time zone) TO service_role;
