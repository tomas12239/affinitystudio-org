-- Provider-specific diagnostics for the Runware and fal Z-Image Turbo adapters.
-- The generic active_external_task_id remains the lifecycle source of truth.

ALTER TABLE public.phototea_image_generations
  ADD COLUMN IF NOT EXISTS runware_task_id character varying,
  ADD COLUMN IF NOT EXISTS fal_request_id character varying;

CREATE UNIQUE INDEX IF NOT EXISTS idx_phototea_image_generations_runware_task_id
  ON public.phototea_image_generations(runware_task_id)
  WHERE runware_task_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_phototea_image_generations_fal_request_id
  ON public.phototea_image_generations(fal_request_id)
  WHERE fal_request_id IS NOT NULL;

COMMENT ON COLUMN public.phototea_image_generations.runware_task_id IS
  'Runware taskUUID for the active or historical Z-Image Turbo attempt';
COMMENT ON COLUMN public.phototea_image_generations.fal_request_id IS
  'fal queue request_id for the active or historical Z-Image Turbo attempt';

-- Read-only verification after applying this migration:
-- SELECT uuid, provider, model, actual_provider, actual_model,
--        active_external_task_id, runware_task_id, fal_request_id,
--        status, refund_status
-- FROM public.phototea_image_generations
-- ORDER BY created_at DESC
-- LIMIT 50;
