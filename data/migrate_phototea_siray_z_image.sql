-- Provider-specific diagnostics for Siray Z-Image Turbo text-to-image tasks.
-- The generic active_external_task_id remains the lifecycle source of truth.

ALTER TABLE public.phototea_image_generations
  ADD COLUMN IF NOT EXISTS siray_task_id character varying;

CREATE UNIQUE INDEX IF NOT EXISTS idx_phototea_image_generations_siray_task_id
  ON public.phototea_image_generations(siray_task_id)
  WHERE siray_task_id IS NOT NULL;

COMMENT ON COLUMN public.phototea_image_generations.siray_task_id IS
  'Siray task_id for the active or historical Z-Image Turbo text-to-image attempt';

-- Read-only verification after applying this migration:
-- SELECT uuid, provider, model, actual_provider, actual_model,
--        active_external_task_id, siray_task_id, status, refund_status
-- FROM public.phototea_image_generations
-- ORDER BY created_at DESC
-- LIMIT 50;
