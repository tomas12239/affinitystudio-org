-- LEGACY DREAMINA TEMPLATE: do not execute this file against Seed Imagine.
-- Seed Imagine production uses seedance2_; use docs/migrations/008_sync_video_runtime_contract.sql.
-- KIE video generation migration. Replace dreaminai_ if DB_TABLE_PREFIX differs.
-- All columns are backfilled defensively because copied/older production tables can predate the install SQL.
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS status character varying DEFAULT 'pending';
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS input_image_url text;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS output_video_url text;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS generated_video_url text;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS prompt text;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS generation_type character varying DEFAULT 'image_to_video';
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS resolution character varying DEFAULT '720p';
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS duration character varying DEFAULT '8s';
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS quality character varying DEFAULT 'standard';
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS requested_model_id character varying;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS model_type character varying;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS replicate_task_id character varying;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS kie_task_id character varying;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS evolink_task_id character varying;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS provider character varying;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS credits_used integer DEFAULT 0;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS error_message text;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS priority integer DEFAULT 0;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS retry_count integer DEFAULT 0;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS cost_time integer;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now();
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS aspect_ratio character varying;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS api_family character varying;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS billing_context character varying DEFAULT 'default';
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS input_audio_url text;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS request_params jsonb;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS provider_error_code character varying;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS provider_error_message text;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS provider_error_stage character varying;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS provider_error_details jsonb;
ALTER TABLE public.dreaminai_video_tasks ADD COLUMN IF NOT EXISTS provider_error_at timestamp with time zone;
ALTER TABLE public.dreaminai_credit_rules ADD COLUMN IF NOT EXISTS billing_context character varying DEFAULT 'default';
ALTER TABLE public.dreaminai_credit_rules ADD COLUMN IF NOT EXISTS generation_type character varying DEFAULT 'image_to_video';
ALTER TABLE public.dreaminai_credit_rules ADD COLUMN IF NOT EXISTS quality character varying DEFAULT 'standard';
ALTER TABLE public.dreaminai_credit_rules ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true;
ALTER TABLE public.dreaminai_credit_rules ADD COLUMN IF NOT EXISTS created_at timestamp with time zone DEFAULT now();
ALTER TABLE public.dreaminai_credit_rules ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone DEFAULT now();
CREATE UNIQUE INDEX IF NOT EXISTS idx_dreaminai_video_tasks_kie_task_id ON public.dreaminai_video_tasks(kie_task_id) WHERE kie_task_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_dreaminai_video_tasks_user_created_at ON public.dreaminai_video_tasks(user_uuid, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_dreaminai_video_tasks_processing ON public.dreaminai_video_tasks(status, updated_at) WHERE status IN ('pending', 'processing');
CREATE INDEX IF NOT EXISTS idx_dreaminai_credit_rules_video_lookup ON public.dreaminai_credit_rules(rule_type, generation_type, model_type, resolution, duration, quality, billing_context) WHERE is_active = true;

-- Veo prices are duration-flat; Seedance prices scale by duration. Review against the KIE account before executing.
INSERT INTO public.dreaminai_credit_rules (rule_type, generation_type, resolution, duration, model_type, quality, credits_consumed, billing_context)
SELECT 'video_generation', generation_type, resolution, duration, model_type, 'standard', credits, billing_context
FROM (VALUES
  ('text_to_video','720p','4s','veo3_lite',20,'default'), ('text_to_video','720p','6s','veo3_lite',20,'default'), ('text_to_video','720p','8s','veo3_lite',20,'default'),
  ('image_to_video','720p','8s','veo3_lite',20,'default'), ('text_to_video','1080p','4s','veo3_lite',30,'default'), ('text_to_video','1080p','6s','veo3_lite',30,'default'), ('text_to_video','1080p','8s','veo3_lite',30,'default'), ('image_to_video','1080p','8s','veo3_lite',30,'default'),
  ('text_to_video','720p','4s','veo3_fast',40,'default'), ('text_to_video','720p','6s','veo3_fast',40,'default'), ('text_to_video','720p','8s','veo3_fast',40,'default'), ('image_to_video','720p','8s','veo3_fast',40,'default'),
  ('text_to_video','1080p','4s','veo3_fast',50,'default'), ('text_to_video','1080p','6s','veo3_fast',50,'default'), ('text_to_video','1080p','8s','veo3_fast',50,'default'), ('image_to_video','1080p','8s','veo3_fast',50,'default'),
  ('text_to_video','720p','4s','veo3',180,'default'), ('text_to_video','720p','6s','veo3',180,'default'), ('text_to_video','720p','8s','veo3',180,'default'), ('image_to_video','720p','8s','veo3',180,'default'),
  ('text_to_video','1080p','4s','veo3',220,'default'), ('text_to_video','1080p','6s','veo3',220,'default'), ('text_to_video','1080p','8s','veo3',220,'default'), ('image_to_video','1080p','8s','veo3',220,'default')
) AS rules(generation_type,resolution,duration,model_type,credits,billing_context)
WHERE NOT EXISTS (SELECT 1 FROM public.dreaminai_credit_rules existing WHERE existing.rule_type='video_generation' AND existing.generation_type=rules.generation_type AND existing.resolution=rules.resolution AND existing.duration=rules.duration AND existing.model_type=rules.model_type AND COALESCE(existing.billing_context,'default')=rules.billing_context);

INSERT INTO public.dreaminai_credit_rules (rule_type, generation_type, resolution, duration, model_type, quality, credits_consumed, billing_context)
SELECT 'video_generation', mode, resolution, seconds::text || 's', model_type, 'standard', CEIL(base_credits * GREATEST(1, seconds / 4.0))::integer, 'home_seedance2'
FROM (VALUES ('bytedance/seedance-2-fast','480p',60), ('bytedance/seedance-2-fast','720p',140), ('bytedance/seedance-2','480p',100), ('bytedance/seedance-2','720p',200), ('bytedance/seedance-2','1080p',500), ('bytedance/seedance-2','4K',1000)) AS models(model_type,resolution,base_credits)
CROSS JOIN (VALUES ('text_to_video'), ('image_to_video')) AS modes(mode)
CROSS JOIN generate_series(4, 15) AS seconds
WHERE NOT EXISTS (SELECT 1 FROM public.dreaminai_credit_rules existing WHERE existing.rule_type='video_generation' AND existing.generation_type=mode AND existing.resolution=models.resolution AND existing.duration=seconds::text || 's' AND existing.model_type=models.model_type AND COALESCE(existing.billing_context,'default')='home_seedance2');
