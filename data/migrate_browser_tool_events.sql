-- Anonymous browser-only image processing diagnostics.
-- No source pixels, output pixels, masks, filenames, or prompts are stored.
-- The production DB_TABLE_PREFIX is phototea_.
CREATE TABLE IF NOT EXISTS public.phototea_browser_tool_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  event_id UUID NOT NULL UNIQUE,
  request_id UUID NOT NULL,
  anonymous_id UUID NOT NULL,
  user_uuid VARCHAR(255),
  operation VARCHAR(20) NOT NULL CHECK (operation IN ('upscale', 'background', 'watermark')),
  event_type VARCHAR(32) NOT NULL CHECK (event_type IN ('processing_started', 'attempt_failed', 'processing_completed', 'processing_failed')),
  status VARCHAR(16) NOT NULL CHECK (status IN ('processing', 'completed', 'failed')),
  error_code VARCHAR(64),
  error_phase VARCHAR(32),
  error_message VARCHAR(300),
  attempt SMALLINT CHECK (attempt BETWEEN 1 AND 3),
  model_tier VARCHAR(32),
  runtime_warm BOOLEAN,
  scale SMALLINT CHECK (scale IN (2, 4)),
  output_format VARCHAR(10) CHECK (output_format IN ('jpg', 'png', 'webp')),
  input_width INTEGER CHECK (input_width BETWEEN 1 AND 16000),
  input_height INTEGER CHECK (input_height BETWEEN 1 AND 16000),
  output_width INTEGER CHECK (output_width BETWEEN 1 AND 32000),
  output_height INTEGER CHECK (output_height BETWEEN 1 AND 32000),
  source_bytes BIGINT CHECK (source_bytes BETWEEN 1 AND 100000000),
  output_bytes BIGINT CHECK (output_bytes BETWEEN 1 AND 100000000),
  duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms BETWEEN 0 AND 600000),
  capabilities JSONB NOT NULL DEFAULT '{}'::JSONB,
  page_path VARCHAR(255),
  locale VARCHAR(16),
  cf_country VARCHAR(8),
  user_agent VARCHAR(300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS phototea_browser_tool_events_request_created_idx
  ON public.phototea_browser_tool_events (request_id, created_at);
CREATE INDEX IF NOT EXISTS phototea_browser_tool_events_operation_created_idx
  ON public.phototea_browser_tool_events (operation, created_at DESC);
CREATE INDEX IF NOT EXISTS phototea_browser_tool_events_status_created_idx
  ON public.phototea_browser_tool_events (status, created_at DESC);
CREATE INDEX IF NOT EXISTS phototea_browser_tool_events_error_created_idx
  ON public.phototea_browser_tool_events (error_code, created_at DESC)
  WHERE error_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS phototea_browser_tool_events_anonymous_created_idx
  ON public.phototea_browser_tool_events (anonymous_id, created_at DESC);

ALTER TABLE public.phototea_browser_tool_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phototea_browser_tool_events FROM anon, authenticated;
GRANT SELECT, INSERT ON public.phototea_browser_tool_events TO service_role;
GRANT USAGE ON SEQUENCE public.phototea_browser_tool_events_id_seq TO service_role;
NOTIFY pgrst, 'reload schema';
