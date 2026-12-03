-- Read-only verification. Every query must return zero rows after applying
-- migrate_add_image_provider_fallback.sql.

WITH required_columns(column_name) AS (
  VALUES
    ('actual_provider'),
    ('actual_model'),
    ('active_external_task_id'),
    ('active_attempt_no'),
    ('active_attempt_started_at'),
    ('grsai_retry_count'),
    ('grsai_retry_claimed_at'),
    ('fallback_status'),
    ('fallback_started_at'),
    ('fallback_reason'),
    ('provider_attempts'),
    ('request_params'),
    ('provider_last_polled_at'),
    ('provider_next_poll_at'),
    ('provider_poll_failures'),
    ('provider_last_state'),
    ('refund_status'),
    ('refund_attempted_at'),
    ('refund_error'),
    ('provider_error_details')
)
SELECT required.column_name AS missing_column
FROM required_columns AS required
LEFT JOIN information_schema.columns AS actual
  ON actual.table_schema = 'public'
 AND actual.table_name = 'dreaminai_image_generations'
 AND actual.column_name = required.column_name
WHERE actual.column_name IS NULL;

WITH required_functions(function_name) AS (
  VALUES
    ('dreaminai_append_image_provider_attempt_event'),
    ('dreaminai_find_image_generation_by_external_task_id'),
    ('dreaminai_claim_grsai_image_retry'),
    ('dreaminai_claim_image_provider_fallback'),
    ('dreaminai_claim_image_provider_poll')
)
SELECT required.function_name AS missing_function
FROM required_functions AS required
LEFT JOIN information_schema.routines AS actual
  ON actual.specific_schema = 'public'
 AND actual.routine_name = required.function_name
WHERE actual.routine_name IS NULL;

SELECT uuid, grsai_retry_count
FROM public.dreaminai_image_generations
WHERE grsai_retry_count < 0 OR grsai_retry_count > 2;

SELECT uuid, status, actual_provider, active_external_task_id
FROM public.dreaminai_image_generations
WHERE status = 'processing'
  AND actual_provider IN ('grsai', 'kie')
  AND active_external_task_id IS NULL
  AND NOT (
    actual_provider = 'kie' AND fallback_status = 'starting'
  )
  AND grsai_retry_claimed_at IS NULL;

SELECT uuid, refund_status, refund_trans_no
FROM public.dreaminai_image_generations
WHERE refund_status = 'succeeded'
  AND (refund_trans_no IS NULL OR refund_trans_no = '');
