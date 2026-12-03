-- Regional image moderation: only explicit approval permits delivery for strict submissions.
-- Apply before enabling the regional application paths. Existing non-strict behavior is preserved.
BEGIN;

CREATE OR REPLACE FUNCTION public.phototea_moderation_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE task_key uuid; verdict text; strict_review boolean;
BEGIN
  IF TG_TABLE_NAME='phototea_image_generations' THEN
    IF NOT EXISTS(SELECT 1 FROM phototea_moderation_submissions WHERE id::text=NEW.uuid) THEN RETURN NEW; END IF;
    task_key:=NEW.uuid::uuid;
  ELSE
    task_key:=NEW.id;
    IF NOT EXISTS(SELECT 1 FROM phototea_moderation_submissions WHERE id=task_key) THEN RETURN NEW; END IF;
  END IF;
  SELECT COALESCE((context->>'regional_strict')::boolean,false) INTO strict_review FROM phototea_moderation_submissions WHERE id=task_key;
  SELECT decision INTO verdict FROM phototea_moderation_outputs WHERE task_id=task_key;
  IF OLD.status IN ('completed','failed') AND NEW.status IS DISTINCT FROM OLD.status THEN RETURN NULL; END IF;
  IF NEW.status <> 'completed' THEN
    IF TG_TABLE_NAME='phototea_image_generations' THEN
      IF NULLIF(NEW.generated_image_url,'') IS NOT NULL OR NULLIF(NEW.r2_url,'') IS NOT NULL THEN RETURN NULL; END IF;
    ELSE
      IF NULLIF(NEW.generated_video_url,'') IS NOT NULL OR NULLIF(NEW.output_video_url,'') IS NOT NULL THEN RETURN NULL; END IF;
    END IF;
  END IF;
  IF OLD.status='moderating' THEN
    IF NEW.active_external_task_id IS DISTINCT FROM OLD.active_external_task_id
       OR NEW.active_attempt_no IS DISTINCT FROM OLD.active_attempt_no THEN RETURN NULL; END IF;
    IF NEW.status<>OLD.status AND NOT COALESCE((
      (NEW.status='completed' AND (verdict='allow' OR (verdict='error' AND NOT strict_review))) OR
      (NEW.status='failed' AND (verdict='block' OR (verdict='error' AND strict_review)))
    ), false) THEN RETURN NULL; END IF;
  END IF;
  IF NEW.status='completed' AND OLD.status<>'completed' AND
    (OLD.status<>'moderating' OR NOT COALESCE((verdict='allow' OR (verdict='error' AND NOT strict_review)),false)) THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.phototea_moderation_finish_output(
 p_task_id uuid,p_owner uuid,p_decision text,p_moderation_id text,p_url text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s phototea_moderation_submissions; o phototea_moderation_outputs; t jsonb;
 debit phototea_credits; refund_key text; reason text; event_ms bigint; event_name text; deliverable boolean;
BEGIN
  IF p_decision NOT IN ('allow','block','error') THEN RAISE EXCEPTION 'invalid_decision'; END IF;
  SELECT * INTO s FROM phototea_moderation_submissions WHERE id=p_task_id;
  IF NOT FOUND THEN RETURN false; END IF;
  deliverable:=p_decision='allow' OR (p_decision='error' AND NOT COALESCE((s.context->>'regional_strict')::boolean,false));
  IF s.kind='image' THEN
    SELECT to_jsonb(x) INTO t FROM phototea_image_generations x WHERE uuid=p_task_id::text FOR UPDATE;
  ELSE
    SELECT to_jsonb(x) INTO t FROM phototea_video_tasks x WHERE id=p_task_id FOR UPDATE;
  END IF;
  SELECT * INTO o FROM phototea_moderation_outputs WHERE task_id=p_task_id FOR UPDATE;
  IF NOT FOUND OR t IS NULL OR o.done OR o.lease_owner IS DISTINCT FROM p_owner OR o.lease_until IS NULL OR o.lease_until<=now()
    OR t->>'status'<>'moderating' THEN RETURN false; END IF;
  IF deliverable AND (p_url IS NULL OR p_url NOT LIKE 'https://%') THEN
    RAISE EXCEPTION 'deliverable_output_required';
  END IF;
  IF p_decision='allow' AND p_moderation_id IS NULL THEN
    RAISE EXCEPTION 'approved_moderation_required';
  END IF;
  UPDATE phototea_moderation_outputs SET decision=p_decision,moderation_id=p_moderation_id WHERE task_id=p_task_id;
  event_ms:=floor(extract(epoch FROM clock_timestamp())*1000);
  reason:=CASE WHEN p_decision='error' THEN 'content_moderation_unavailable_refunded' ELSE 'content_moderation_blocked_refunded' END;
  IF deliverable THEN
    IF s.kind='image' THEN
      UPDATE phototea_image_generations SET status='completed',generated_image_url=p_url,r2_url=p_url,
        error_message='',provider_last_state='succeeded',updated_at=now() WHERE uuid=p_task_id::text;
    ELSE
      UPDATE phototea_video_tasks SET status='completed',generated_video_url=p_url,output_video_url=p_url,
        error_message=NULL,provider_last_state='succeeded',updated_at=now() WHERE id=p_task_id;
    END IF;
    -- The center accepts delivered receipts only for explicit allow.
    event_name:=CASE WHEN p_decision='allow' THEN 'delivered' ELSE NULL END;
  ELSE
    SELECT * INTO debit FROM phototea_credits WHERE user_uuid=s.user_uuid AND credits<0 AND trans_no=
      COALESCE(NULLIF(t->>'credit_trans_no',''), 'image-generate:'||p_task_id::text);
    IF debit.trans_no IS NULL THEN
      SELECT * INTO debit FROM phototea_credits WHERE user_uuid=s.user_uuid AND credits<0 AND trans_no='video-reserve:'||p_task_id::text;
    END IF;
    refund_key:=CASE WHEN s.kind='image' THEN 'image-refund:' ELSE 'generation_refund:video:' END||p_task_id::text;
    IF debit.trans_no IS NOT NULL THEN
      INSERT INTO phototea_credits(trans_no,user_uuid,credits,trans_type,created_at,expired_at,order_no)
       VALUES(refund_key,s.user_uuid,-debit.credits,'refund',now(),debit.expired_at,COALESCE(debit.order_no,''))
       ON CONFLICT(trans_no) DO NOTHING;
    ELSIF COALESCE((t->>'credits_used')::integer,0)>0 THEN
      RAISE EXCEPTION 'moderation_refund_reservation_missing';
    END IF;
    IF s.kind='image' THEN
      UPDATE phototea_image_generations SET status='failed',generated_image_url=NULL,
        error_message=reason,refund_trans_no=refund_key,refund_status='succeeded',refund_attempted_at=now(),
        refund_error=NULL,updated_at=now() WHERE uuid=p_task_id::text;
    ELSE
      UPDATE phototea_video_tasks SET status='failed',generated_video_url=NULL,output_video_url=NULL,
        error_message=reason,refund_status='succeeded',refund_attempted_at=now(),refund_error=NULL,updated_at=now()
        WHERE id=p_task_id;
    END IF;
    IF debit.trans_no IS NOT NULL THEN
    INSERT INTO phototea_moderation_outbox(id,event) VALUES('refund:'||p_task_id::text,jsonb_build_object(
      'business_request_id',s.business_request_id,'output_id',p_task_id::text,'moderation_id',p_moderation_id,
      'event_type','refund_succeeded','occurred_at',event_ms)) ON CONFLICT(id) DO NOTHING;
    END IF;
    event_name:=CASE WHEN p_decision='block' THEN 'output_block_enforced' ELSE NULL END;
  END IF;
  IF event_name IS NOT NULL THEN
    INSERT INTO phototea_moderation_outbox(id,event) VALUES('output:'||p_task_id::text,jsonb_build_object(
      'business_request_id',s.business_request_id,'output_id',p_task_id::text,'moderation_id',p_moderation_id,
      'event_type',event_name,'occurred_at',event_ms)) ON CONFLICT(id) DO NOTHING;
  END IF;
  UPDATE phototea_moderation_outputs SET done=true,candidate='{}'::jsonb,lease_owner=NULL,lease_until=NULL WHERE task_id=p_task_id;
  RETURN true;
END $$;

COMMIT;
