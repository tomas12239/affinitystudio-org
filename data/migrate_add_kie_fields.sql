-- kie.ai 接口迁移数据库脚本
-- 为 image_generations 表添加 kie.ai 相关字段

-- 添加 kie.ai 相关字段
ALTER TABLE public.image_generations 
  ADD COLUMN IF NOT EXISTS kie_task_id character varying(255),
  ADD COLUMN IF NOT EXISTS kie_original_url text,
  ADD COLUMN IF NOT EXISTS r2_url text,
  ADD COLUMN IF NOT EXISTS provider character varying(50),
  ADD COLUMN IF NOT EXISTS model character varying(100),
  ADD COLUMN IF NOT EXISTS error_message text,
  ADD COLUMN IF NOT EXISTS cost_time integer;

-- 创建索引以加速查询
CREATE INDEX IF NOT EXISTS idx_image_generations_kie_task_id 
  ON public.image_generations(kie_task_id);

CREATE INDEX IF NOT EXISTS idx_image_generations_provider 
  ON public.image_generations(provider);

CREATE INDEX IF NOT EXISTS idx_image_generations_status 
  ON public.image_generations(status);

-- 更新现有记录，标记为 replicate 提供商
UPDATE public.image_generations 
SET provider = 'replicate' 
WHERE provider IS NULL;

-- 添加注释
COMMENT ON COLUMN public.image_generations.kie_task_id IS 'kie.ai 任务ID';
COMMENT ON COLUMN public.image_generations.kie_original_url IS 'kie.ai 原始图片URL';
COMMENT ON COLUMN public.image_generations.r2_url IS 'R2 存储备份URL';
COMMENT ON COLUMN public.image_generations.provider IS '图片生成提供商 (replicate/kie)';
COMMENT ON COLUMN public.image_generations.model IS '使用的模型名称';
COMMENT ON COLUMN public.image_generations.error_message IS '错误信息';
COMMENT ON COLUMN public.image_generations.cost_time IS '生成耗时（秒）';
