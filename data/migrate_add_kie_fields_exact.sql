-- 为 image_generations 表添加 kie.ai 相关字段
ALTER TABLE public.image_generations 
  ADD COLUMN IF NOT EXISTS kie_task_id character varying(255),
  ADD COLUMN IF NOT EXISTS kie_original_url text,
  ADD COLUMN IF NOT EXISTS r2_url text,
  ADD COLUMN IF NOT EXISTS provider character varying(50),
  ADD COLUMN IF NOT EXISTS model character varying(100),
  ADD COLUMN IF NOT EXISTS error_message text,
  ADD COLUMN IF NOT EXISTS cost_time integer;

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_image_generations_kie_task_id 
  ON public.image_generations(kie_task_id);

CREATE INDEX IF NOT EXISTS idx_image_generations_provider 
  ON public.image_generations(provider);

CREATE INDEX IF NOT EXISTS idx_image_generations_status 
  ON public.image_generations(status);

-- 更新现有记录
UPDATE public.image_generations 
SET provider = 'replicate' 
WHERE provider IS NULL;
