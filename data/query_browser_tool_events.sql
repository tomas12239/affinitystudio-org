-- Run after migrate_browser_tool_events.sql in Supabase SQL Editor.
-- Replace the example UUID with the full ID shown in the result card tooltip.

-- Confirm that browser events are arriving.
SELECT created_at, request_id, operation, event_type, status, model_tier,
       runtime_warm, duration_ms, output_width, output_height, output_bytes
FROM public.phototea_browser_tool_events
ORDER BY created_at DESC
LIMIT 20;

-- Trace one processing request from start through retries and completion.
SELECT created_at, request_id, operation, event_type, status, attempt,
       model_tier, runtime_warm, scale, input_width, input_height, output_width, output_height,
       source_bytes, output_bytes, duration_ms, error_code, error_phase, error_message,
       capabilities, cf_country, user_agent
FROM public.phototea_browser_tool_events
WHERE request_id = '00000000-0000-0000-0000-000000000000'
ORDER BY created_at, id;

-- Recent failures and their causes.
SELECT created_at, request_id, operation, event_type, attempt,
       error_code, error_phase, error_message, model_tier, duration_ms
FROM public.phototea_browser_tool_events
WHERE event_type IN ('attempt_failed', 'processing_failed')
ORDER BY created_at DESC
LIMIT 100;

-- Started requests with no terminal event after five minutes.
SELECT started.request_id, started.operation, started.created_at AS started_at
FROM public.phototea_browser_tool_events AS started
WHERE started.event_type = 'processing_started'
  AND started.created_at < NOW() - INTERVAL '5 minutes'
  AND NOT EXISTS (
    SELECT 1 FROM public.phototea_browser_tool_events AS terminal
    WHERE terminal.request_id = started.request_id
      AND terminal.event_type IN ('processing_completed', 'processing_failed')
  )
ORDER BY started.created_at DESC
LIMIT 100;
