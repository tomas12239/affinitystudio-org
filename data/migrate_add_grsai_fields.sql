ALTER TABLE public.dreaminai_image_generations
  ADD COLUMN IF NOT EXISTS grsai_task_id character varying(255),
  ADD COLUMN IF NOT EXISTS grsai_original_url text;

CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_grsai_task_id
  ON public.dreaminai_image_generations(grsai_task_id);
