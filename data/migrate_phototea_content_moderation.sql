-- Additive migration. Private tables are accessible only to service_role.
-- Apply before setting MODERATION_ENABLED=true in config/moderation.ts.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
CREATE TABLE IF NOT EXISTS public.phototea_moderation_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_uuid text NOT NULL,
  client_request_id text NOT NULL,
  payload_hash text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('image','video')),
  endpoint text NOT NULL,
  business_request_id text NOT NULL,
  user_ref text NOT NULL,
  context jsonb NOT NULL,
  status text NOT NULL DEFAULT 'checking' CHECK(status IN ('checking','submitting','finished')),
  input_moderation_id text,
  input_payload jsonb,
  input_decision text,
  response_json jsonb,
  response_status integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_uuid,client_request_id)
);
CREATE TABLE IF NOT EXISTS public.phototea_moderation_outputs (
  task_id uuid PRIMARY KEY REFERENCES public.phototea_moderation_submissions(id),
  kind text NOT NULL CHECK(kind IN ('image','video')),
  candidate jsonb NOT NULL,
  revision text NOT NULL,
  moderation_id text,
  decision text CHECK(decision IN ('allow','block','error')),
  done boolean NOT NULL DEFAULT false,
  lease_owner uuid,
  lease_until timestamptz,
  next_poll_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  deadline_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes'
);
CREATE INDEX IF NOT EXISTS phototea_moderation_output_pending ON public.phototea_moderation_outputs(created_at) WHERE NOT done;
CREATE TABLE IF NOT EXISTS public.phototea_moderation_outbox (
  id text PRIMARY KEY,
  event jsonb NOT NULL,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS phototea_moderation_outbox_pending ON public.phototea_moderation_outbox(created_at) WHERE sent_at IS NULL;
ALTER TABLE public.phototea_moderation_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phototea_moderation_outputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phototea_moderation_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phototea_moderation_submissions, public.phototea_moderation_outputs, public.phototea_moderation_outbox FROM anon,authenticated;
GRANT ALL ON public.phototea_moderation_submissions, public.phototea_moderation_outputs, public.phototea_moderation_outbox TO service_role;

-- Renamed legacy tables can retain an old constraint name. Replace only
-- single-column status checks, not unrelated business constraints.
DO $$ DECLARE c record; BEGIN
  FOR c IN SELECT con.conname,con.conrelid::regclass AS tbl FROM pg_constraint con
    JOIN pg_attribute a ON a.attrelid=con.conrelid AND a.attname='status'
    WHERE con.contype='c' AND con.conkey=ARRAY[a.attnum]::smallint[]
      AND con.conrelid IN ('public.phototea_video_tasks'::regclass,'public.phototea_image_generations'::regclass)
  LOOP EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',c.tbl,c.conname); END LOOP;
END $$;
ALTER TABLE public.phototea_video_tasks ADD CONSTRAINT phototea_video_tasks_status_check
 CHECK(status IN ('pending','processing','moderating','completed','failed','canceled'));
ALTER TABLE public.phototea_image_generations ADD CONSTRAINT phototea_image_generations_status_check
 CHECK(status IN ('pending','processing','moderating','completed','failed'));

-- Stops stale provider callbacks, failure handlers and fallback claims from
-- moving an output awaiting review back to processing/failed/completed.
-- Also fence legacy refund code: a stale failed callback must not credit a
-- quarantined/approved task even if its attempted status update was rejected.
CREATE OR REPLACE FUNCTION public.phototea_moderation_refund_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE task_key uuid; task_kind text; task_status text; verdict text;
BEGIN
  IF NEW.credits<=0 OR NEW.trans_no !~ '^(generation_refund:(image|video):|image-refund:)[a-f0-9-]{36}$' THEN RETURN NEW; END IF;
  task_key:=(CASE WHEN NEW.trans_no LIKE 'image-refund:%' THEN split_part(NEW.trans_no,':',2) ELSE split_part(NEW.trans_no,':',3) END)::uuid;
  SELECT kind INTO task_kind FROM phototea_moderation_submissions WHERE id=task_key AND user_uuid=NEW.user_uuid;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF task_kind='image' THEN
    SELECT status INTO task_status FROM phototea_image_generations WHERE uuid=task_key::text FOR UPDATE;
  ELSE
    SELECT status INTO task_status FROM phototea_video_tasks WHERE id=task_key FOR UPDATE;
  END IF;
  SELECT decision INTO verdict FROM phototea_moderation_outputs WHERE task_id=task_key;
  -- Preserve original provider-submit refunds; fence only quarantined outputs.
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF task_kind='image' AND NEW.trans_no IS DISTINCT FROM (
    SELECT 'image-refund:'||task_key::text
    FROM phototea_image_generations WHERE uuid=task_key::text
  ) THEN RETURN NULL; END IF;
  IF task_status='failed' OR (task_status='moderating' AND verdict IN ('block','error')) THEN RETURN NEW; END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS phototea_moderation_refund_guard ON public.phototea_credits;
CREATE TRIGGER phototea_moderation_refund_guard BEFORE INSERT ON public.phototea_credits
 FOR EACH ROW EXECUTE FUNCTION public.phototea_moderation_refund_guard();

CREATE OR REPLACE FUNCTION public.phototea_moderation_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=public AS $$
DECLARE task_key uuid; verdict text;
BEGIN
  IF TG_TABLE_NAME='phototea_image_generations' THEN
    IF NOT EXISTS(SELECT 1 FROM phototea_moderation_submissions WHERE id::text=NEW.uuid) THEN RETURN NEW; END IF;
    task_key:=NEW.uuid::uuid;
  ELSE
    task_key:=NEW.id;
    IF NOT EXISTS(SELECT 1 FROM phototea_moderation_submissions WHERE id=task_key) THEN RETURN NEW; END IF;
  END IF;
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
      (NEW.status='completed' AND verdict IN ('allow','error')) OR
      (NEW.status='failed' AND verdict='block')
    ), false) THEN RETURN NULL; END IF;
  END IF;
  IF NEW.status='completed' AND OLD.status<>'completed' AND
    (OLD.status<>'moderating' OR verdict NOT IN ('allow','error')) THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS phototea_moderation_guard ON public.phototea_image_generations;
CREATE TRIGGER phototea_moderation_guard BEFORE UPDATE ON public.phototea_image_generations
 FOR EACH ROW EXECUTE FUNCTION public.phototea_moderation_guard();
DROP TRIGGER IF EXISTS phototea_moderation_guard ON public.phototea_video_tasks;
CREATE TRIGGER phototea_moderation_guard BEFORE UPDATE ON public.phototea_video_tasks
 FOR EACH ROW EXECUTE FUNCTION public.phototea_moderation_guard();

CREATE OR REPLACE FUNCTION public.phototea_moderation_claim_output(p_task_id uuid,p_candidate jsonb,p_revision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s phototea_moderation_submissions; t jsonb; o phototea_moderation_outputs;
BEGIN
  SELECT * INTO s FROM phototea_moderation_submissions WHERE id=p_task_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF s.kind='image' THEN
    SELECT to_jsonb(x) INTO t FROM phototea_image_generations x WHERE uuid=p_task_id::text FOR UPDATE;
  ELSE
    SELECT to_jsonb(x) INTO t FROM phototea_video_tasks x WHERE id=p_task_id FOR UPDATE;
  END IF;
  IF t IS NULL OR t->>'user_uuid'<>s.user_uuid THEN RETURN NULL; END IF;
  SELECT * INTO o FROM phototea_moderation_outputs WHERE task_id=p_task_id;
  IF FOUND THEN RETURN to_jsonb(o); END IF;
  IF t->>'status'<>'processing' OR COALESCE(t->>'active_external_task_id',t->>'replicate_prediction_id',t->>'kie_task_id',t->>'evolink_task_id',t->>'grsai_task_id',t->>'replicate_task_id') IS DISTINCT FROM p_candidate->>'externalTaskId'
    OR COALESCE((t->>'active_attempt_no')::integer,1)<>(p_candidate->>'attemptNo')::integer THEN RETURN NULL; END IF;
  INSERT INTO phototea_moderation_outputs(task_id,kind,candidate,revision)
    VALUES(p_task_id,s.kind,p_candidate,p_revision) RETURNING * INTO o;
  IF s.kind='image' THEN
    UPDATE phototea_image_generations SET status='moderating',updated_at=now() WHERE uuid=p_task_id::text;
  ELSE
    UPDATE phototea_video_tasks SET status='moderating',updated_at=now() WHERE id=p_task_id;
  END IF;
  RETURN to_jsonb(o);
END $$;

-- Final transition, refund and durable receipts commit together. No frontend
-- or provider callback can independently credit a quarantined task.
CREATE OR REPLACE FUNCTION public.phototea_moderation_finish_output(
 p_task_id uuid,p_owner uuid,p_decision text,p_moderation_id text,p_url text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s phototea_moderation_submissions; o phototea_moderation_outputs; t jsonb;
 debit phototea_credits; refund_key text; reason text; event_ms bigint; event_name text;
BEGIN
  IF p_decision NOT IN ('allow','block','error') THEN RAISE EXCEPTION 'invalid_decision'; END IF;
  SELECT * INTO s FROM phototea_moderation_submissions WHERE id=p_task_id;
  IF NOT FOUND THEN RETURN false; END IF;
  IF s.kind='image' THEN
    SELECT to_jsonb(x) INTO t FROM phototea_image_generations x WHERE uuid=p_task_id::text FOR UPDATE;
  ELSE
    SELECT to_jsonb(x) INTO t FROM phototea_video_tasks x WHERE id=p_task_id FOR UPDATE;
  END IF;
  SELECT * INTO o FROM phototea_moderation_outputs WHERE task_id=p_task_id FOR UPDATE;
  IF NOT FOUND OR t IS NULL OR o.done OR o.lease_owner IS DISTINCT FROM p_owner OR o.lease_until IS NULL OR o.lease_until<=now()
    OR t->>'status'<>'moderating' THEN RETURN false; END IF;
  IF p_decision IN ('allow','error') AND (p_url IS NULL OR p_url NOT LIKE 'https://%') THEN
    RAISE EXCEPTION 'deliverable_output_required';
  END IF;
  IF p_decision='allow' AND p_moderation_id IS NULL THEN
    RAISE EXCEPTION 'approved_moderation_required';
  END IF;
  UPDATE phototea_moderation_outputs SET decision=p_decision,moderation_id=p_moderation_id WHERE task_id=p_task_id;
  event_ms:=floor(extract(epoch FROM clock_timestamp())*1000);
  reason:='content_moderation_blocked_refunded';
  IF p_decision IN ('allow','error') THEN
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
    INSERT INTO phototea_moderation_outbox(id,event) VALUES('refund:'||p_task_id::text,jsonb_build_object(
      'business_request_id',s.business_request_id,'output_id',p_task_id::text,'moderation_id',p_moderation_id,
      'event_type','refund_succeeded','occurred_at',event_ms)) ON CONFLICT(id) DO NOTHING;
    event_name:='output_block_enforced';
  END IF;
  IF event_name IS NOT NULL THEN
    INSERT INTO phototea_moderation_outbox(id,event) VALUES('output:'||p_task_id::text,jsonb_build_object(
      'business_request_id',s.business_request_id,'output_id',p_task_id::text,'moderation_id',p_moderation_id,
      'event_type',event_name,'occurred_at',event_ms)) ON CONFLICT(id) DO NOTHING;
  END IF;
  UPDATE phototea_moderation_outputs SET done=true,candidate='{}'::jsonb,lease_owner=NULL,lease_until=NULL WHERE task_id=p_task_id;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.phototea_moderation_finish_input(
 p_id uuid,p_moderation_id text,p_decision text,p_response jsonb,p_status integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s phototea_moderation_submissions;
BEGIN
  UPDATE phototea_moderation_submissions SET status='finished',input_moderation_id=p_moderation_id,
    input_decision=p_decision,input_payload=NULL,response_json=p_response,response_status=p_status,updated_at=now()
    WHERE id=p_id AND status='checking' RETURNING * INTO s;
  IF FOUND AND p_decision='block' THEN
    INSERT INTO phototea_moderation_outbox(id,event) VALUES('input:'||p_id::text,jsonb_build_object(
      'business_request_id',s.business_request_id,'moderation_id',p_moderation_id,
      'event_type','input_block_enforced','occurred_at',floor(extract(epoch FROM clock_timestamp())*1000)))
      ON CONFLICT(id) DO NOTHING;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.phototea_moderation_claim_output(uuid,jsonb,text),
 public.phototea_moderation_finish_output(uuid,uuid,text,text,text),
 public.phototea_moderation_finish_input(uuid,text,text,jsonb,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.phototea_moderation_claim_output(uuid,jsonb,text),
 public.phototea_moderation_finish_output(uuid,uuid,text,text,text),
 public.phototea_moderation_finish_input(uuid,text,text,jsonb,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.phototea_moderation_pending_images()
RETURNS SETOF public.phototea_image_generations LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  SELECT t.* FROM phototea_image_generations t
  JOIN phototea_moderation_submissions s ON s.id::text=t.uuid
  WHERE t.status='processing' AND s.input_decision='allow'
    AND (t.provider_next_poll_at IS NULL OR t.provider_next_poll_at<=now())
  ORDER BY t.provider_next_poll_at NULLS FIRST,t.created_at LIMIT 9
$$;
REVOKE ALL ON FUNCTION public.phototea_moderation_pending_images() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.phototea_moderation_pending_images() TO service_role;
-- Quarantined paid trials still occupy their original quota.
DO $$ DECLARE fn regprocedure; original text; revised text; BEGIN
  fn:=to_regprocedure('public.phototea_reserve_video_trial(text,text,integer,integer)');
  IF fn IS NOT NULL THEN
    original:=pg_get_functiondef(fn);
    revised:=replace(original, 'FILTER (WHERE status = ''processing'')', 'FILTER (WHERE status IN (''processing'',''moderating''))');
    revised:=replace(revised, 'status IN (''processing'', ''completed'')', 'status IN (''processing'', ''moderating'', ''completed'')');
    IF revised<>original THEN EXECUTE revised; END IF;
  END IF;
END $$;
COMMIT;
