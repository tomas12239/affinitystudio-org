ALTER TABLE public.dreaminai_image_generations
  ADD COLUMN IF NOT EXISTS provider_error_code VARCHAR,
  ADD COLUMN IF NOT EXISTS provider_error_message TEXT,
  ADD COLUMN IF NOT EXISTS provider_error_stage VARCHAR,
  ADD COLUMN IF NOT EXISTS provider_error_at TIMESTAMP WITH TIME ZONE;

CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_provider_error_at
  ON public.dreaminai_image_generations(provider_error_at);
