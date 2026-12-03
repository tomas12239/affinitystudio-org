-- Apply before deploying Lite-only Veo trials. Preserve historical Fast usage in the quota.
-- No existing rows or credit balances are modified.
CREATE OR REPLACE FUNCTION public.seedance2_reserve_video_trial(
  p_task_id text, p_user_uuid text, p_credits integer, p_limit integer
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  used_count integer;
  processing_count integer;
BEGIN
  IF p_credits IS NULL OR p_limit IS NULL OR p_credits NOT IN (15, 30) OR p_limit NOT IN (1, 2) THEN
    RAISE EXCEPTION 'invalid_trial_policy';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(p_user_uuid));
  -- Serialize reservation with zero-credit orphan cleanup on the task row.
  PERFORM 1 FROM seedance2_video_tasks
      WHERE id = p_task_id::uuid AND user_uuid = p_user_uuid AND status = 'processing'
      FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'trial_task_not_found';
  END IF;
  IF EXISTS (SELECT 1 FROM seedance2_credits WHERE trans_no = 'video-reserve:' || p_task_id AND user_uuid = p_user_uuid) THEN
    -- A repeated HTTP submission must never call the provider again.
    RETURN 'trial_video_in_progress';
  END IF;
  SELECT count(*), count(*) FILTER (WHERE status = 'processing')
    INTO used_count, processing_count FROM seedance2_video_tasks
    WHERE user_uuid = p_user_uuid AND id <> p_task_id::uuid
      AND requested_model_id IN ('seed-fast-video-1-0', 'veo-3-1-fast', 'veo-3-1-lite')
      AND status IN ('processing', 'completed') AND credits_used > 0;
  IF processing_count > 0 THEN RETURN 'trial_video_in_progress'; END IF;
  IF used_count >= p_limit THEN RETURN 'trial_video_limit_reached'; END IF;
  IF NOT seedance2_consume_generation_credit(p_user_uuid, 'video-reserve:' || p_task_id, p_credits, now() + interval '1 year') THEN
    RETURN 'insufficient_credits';
  END IF;
  UPDATE seedance2_video_tasks SET credits_used = p_credits WHERE id = p_task_id::uuid AND user_uuid = p_user_uuid;
  RETURN 'reserved';
END;
$$;
REVOKE ALL ON FUNCTION public.seedance2_reserve_video_trial(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seedance2_reserve_video_trial(text, text, integer, integer) TO service_role;
