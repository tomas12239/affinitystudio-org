BEGIN;
-- Generated reference: verify target schema before applying. Includes the lifecycle columns required by this feature.
-- This migration changes no existing subscriptions, orders or balances.
ALTER TABLE public.phototea_orders
  ADD COLUMN IF NOT EXISTS payment_provider varchar(20),
  ADD COLUMN IF NOT EXISTS order_type varchar(32),
  ADD COLUMN IF NOT EXISTS renewal_of_order_no varchar(255),
  ADD COLUMN IF NOT EXISTS provider_transaction_id varchar(255),
  ADD COLUMN IF NOT EXISTS provider_event_id varchar(255),
  ADD COLUMN IF NOT EXISTS subscription_status varchar(32);
CREATE TABLE IF NOT EXISTS public.phototea_billing_locks (
  key text PRIMARY KEY, token uuid NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS public.phototea_annual_changes (
  id uuid PRIMARY KEY, user_uuid text NOT NULL, subscription_id text NOT NULL,
  anchor_order_no text NOT NULL, from_plan jsonb NOT NULL, to_plan jsonb NOT NULL,
  effective_at bigint NOT NULL, expires_at timestamptz NOT NULL, fingerprint text NOT NULL,
  schedule_id text, state text NOT NULL CHECK (state IN ('quoted','submitting','scheduled','cancel_requested','cancelled','applied','review')),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS phototea_one_open_annual_change
ON public.phototea_annual_changes(subscription_id)
WHERE state IN ('submitting','scheduled','cancel_requested','review');
CREATE INDEX IF NOT EXISTS phototea_annual_subscription ON public.phototea_annual_changes(subscription_id, created_at DESC);
CREATE TABLE IF NOT EXISTS public.phototea_annual_invoice_receipts (
  invoice_id text PRIMARY KEY, subscription_id text NOT NULL, price_id text NOT NULL,
  amount_paid bigint NOT NULL, period_start bigint NOT NULL, period_end bigint NOT NULL,
  order_no text NOT NULL, event_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.phototea_billing_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phototea_annual_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phototea_annual_invoice_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phototea_billing_locks, public.phototea_annual_changes, public.phototea_annual_invoice_receipts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.phototea_billing_locks, public.phototea_annual_changes, public.phototea_annual_invoice_receipts TO service_role;

CREATE OR REPLACE FUNCTION public.phototea_acquire_billing_lock(p_key text, p_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public.phototea_billing_locks(key,token,expires_at)
    VALUES(p_key,p_token,now()+interval '600 seconds')
  ON CONFLICT(key) DO UPDATE SET token=excluded.token, expires_at=excluded.expires_at
    WHERE public.phototea_billing_locks.expires_at < now();
  RETURN FOUND;
END $$;
CREATE OR REPLACE FUNCTION public.phototea_release_billing_lock(p_key text,p_token uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  DELETE FROM public.phototea_billing_locks WHERE key=p_key AND token=p_token;
$$;

CREATE OR REPLACE FUNCTION public.phototea_fulfill_annual_invoice(
  p_change_id uuid, p_invoice_id text, p_event_id text, p_price_id text,
  p_amount_paid bigint, p_currency text, p_start bigint, p_end bigint, p_paid_at timestamptz
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  c public.phototea_annual_changes%ROWTYPE;
  anchor public.phototea_orders%ROWTYPE;
  receipt public.phototea_annual_invoice_receipts%ROWTYPE;
  plan jsonb;
  order_id text;
BEGIN
  IF p_invoice_id IS NULL OR p_invoice_id='' OR p_event_id IS NULL OR p_event_id='' OR
     p_amount_paid IS NULL OR p_amount_paid<0 OR p_end IS NULL OR p_start IS NULL OR p_end<=p_start OR p_paid_at IS NULL THEN
    RAISE EXCEPTION 'invalid invoice';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('phototea_:invoice:'||p_invoice_id,0));
  SELECT * INTO c FROM public.phototea_annual_changes WHERE id=p_change_id FOR UPDATE;
  IF NOT FOUND OR c.state='quoted' THEN RAISE EXCEPTION 'unknown managed subscription'; END IF;
  SELECT * INTO receipt FROM public.phototea_annual_invoice_receipts WHERE invoice_id=p_invoice_id;
  IF FOUND THEN
    IF receipt.subscription_id<>c.subscription_id OR receipt.price_id<>p_price_id OR receipt.amount_paid<>p_amount_paid
       OR receipt.period_start<>p_start OR receipt.period_end<>p_end THEN RAISE EXCEPTION 'invoice conflict'; END IF;
    RETURN 'duplicate';
  END IF;
  SELECT * INTO anchor FROM public.phototea_orders
    WHERE order_no=c.anchor_order_no AND user_uuid=c.user_uuid AND sub_id=c.subscription_id
      AND payment_provider='stripe' AND status='paid';
  IF NOT FOUND THEN RAISE EXCEPTION 'anchor mismatch'; END IF;
  IF c.to_plan->>'price_id'=p_price_id THEN
    IF c.state IN ('cancelled','quoted') OR p_start<c.effective_at THEN RAISE EXCEPTION 'unexpected annual invoice'; END IF;
    plan:=c.to_plan;
  ELSIF c.from_plan->>'price_id'=p_price_id THEN
    IF p_start>=c.effective_at AND c.state<>'cancelled' THEN RAISE EXCEPTION 'unexpected monthly invoice'; END IF;
    plan:=c.from_plan;
  ELSE RAISE EXCEPTION 'unrecognized price'; END IF;
  IF p_currency IS NULL OR plan->>'currency'<>p_currency OR (plan->>'credits')::integer<=0 THEN RAISE EXCEPTION 'invalid plan'; END IF;
  IF EXISTS(SELECT 1 FROM public.phototea_orders WHERE payment_provider='stripe' AND provider_transaction_id=p_invoice_id) THEN
    RAISE EXCEPTION 'invoice already belongs to another fulfillment path';
  END IF;
  order_id:='annual_invoice_'||p_invoice_id;
  INSERT INTO public.phototea_orders (
    order_no,created_at,user_uuid,user_email,amount,interval,expired_at,status,credits,currency,
    sub_id,sub_period_start,sub_period_end,product_id,product_name,valid_months,paid_at,
    payment_provider,order_type,renewal_of_order_no,provider_transaction_id,provider_event_id,subscription_status,order_detail
  ) VALUES (
    order_id,now(),c.user_uuid,anchor.user_email,p_amount_paid,plan->>'interval',to_timestamp(p_end)+interval '24 hours','paid',
    (plan->>'credits')::integer,p_currency,c.subscription_id,p_start,p_end,plan->>'product_id',plan->>'product_name',
    (plan->>'valid_months')::integer,p_paid_at,'stripe','subscription_renewal',c.anchor_order_no,p_invoice_id,p_event_id,'active',
    jsonb_build_object('annual_change_id',c.id,'plan_snapshot',plan,'policy','annual_upfront_keep_old_v1')::text
  );
  INSERT INTO public.phototea_credits(trans_no,created_at,user_uuid,trans_type,credits,order_no,expired_at)
    VALUES('annual_credit_'||p_invoice_id,now(),c.user_uuid,'order_pay',(plan->>'credits')::integer,order_id,to_timestamp(p_end)+interval '24 hours');
  INSERT INTO public.phototea_annual_invoice_receipts(invoice_id,subscription_id,price_id,amount_paid,period_start,period_end,order_no,event_id)
    VALUES(p_invoice_id,c.subscription_id,p_price_id,p_amount_paid,p_start,p_end,order_id,p_event_id);
  IF plan->>'interval'='year' THEN
    UPDATE public.phototea_annual_changes SET state='applied',updated_at=now() WHERE id=c.id;
  END IF;
  RETURN 'created';
END $$;
REVOKE ALL ON FUNCTION public.phototea_acquire_billing_lock(text,uuid), public.phototea_release_billing_lock(text,uuid),
  public.phototea_fulfill_annual_invoice(uuid,text,text,text,bigint,text,bigint,bigint,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.phototea_acquire_billing_lock(text,uuid), public.phototea_release_billing_lock(text,uuid),
  public.phototea_fulfill_annual_invoice(uuid,text,text,text,bigint,text,bigint,bigint,timestamptz) TO service_role;

-- Immediate annual policy extension; follows the base schema above. No balances changed.
ALTER TABLE public.phototea_annual_changes
 ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'period_end',
 ADD COLUMN IF NOT EXISTS invoice_id text,
 ADD COLUMN IF NOT EXISTS payment_url text;
ALTER TABLE public.phototea_annual_changes DROP CONSTRAINT IF EXISTS phototea_annual_changes_state_check;
ALTER TABLE public.phototea_annual_changes ADD CONSTRAINT phototea_annual_changes_state_check
 CHECK(state IN ('quoted','submitting','scheduled','cancel_requested','cancelled','applied','review','awaiting_payment','expired'));
DROP INDEX IF EXISTS public.phototea_one_open_annual_change;
CREATE UNIQUE INDEX phototea_one_open_annual_change ON public.phototea_annual_changes(subscription_id)
 WHERE state IN ('submitting','scheduled','cancel_requested','review','awaiting_payment');
CREATE UNIQUE INDEX IF NOT EXISTS phototea_annual_purchase_anchor ON public.phototea_annual_changes(anchor_order_no) WHERE mode='purchase';
CREATE OR REPLACE FUNCTION public.phototea_fulfill_annual_invoice(
  p_change_id uuid, p_invoice_id text, p_event_id text, p_price_id text,
  p_amount_paid bigint, p_currency text, p_start bigint, p_end bigint, p_paid_at timestamptz
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  c public.phototea_annual_changes%ROWTYPE;
  anchor public.phototea_orders%ROWTYPE;
  receipt public.phototea_annual_invoice_receipts%ROWTYPE;
  plan jsonb;
  order_id text;
  initial boolean;
BEGIN
  IF p_invoice_id IS NULL OR p_invoice_id='' OR p_event_id IS NULL OR p_event_id='' OR
     p_amount_paid IS NULL OR p_amount_paid<0 OR p_end IS NULL OR p_start IS NULL OR p_end<=p_start OR p_paid_at IS NULL THEN
    RAISE EXCEPTION 'invalid invoice';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('phototea_:invoice:'||p_invoice_id,0));
  SELECT * INTO c FROM public.phototea_annual_changes WHERE id=p_change_id FOR UPDATE;
  IF NOT FOUND OR c.state='quoted' THEN RAISE EXCEPTION 'unknown managed subscription'; END IF;
  SELECT * INTO receipt FROM public.phototea_annual_invoice_receipts WHERE invoice_id=p_invoice_id;
  IF FOUND THEN
    IF receipt.subscription_id<>c.subscription_id OR receipt.price_id<>p_price_id OR receipt.amount_paid<>p_amount_paid
       OR receipt.period_start<>p_start OR receipt.period_end<>p_end THEN RAISE EXCEPTION 'invoice conflict'; END IF;
    RETURN 'duplicate';
  END IF;
  initial := c.mode='purchase' AND c.invoice_id=p_invoice_id;
  SELECT * INTO anchor FROM public.phototea_orders
    WHERE order_no=c.anchor_order_no AND user_uuid=c.user_uuid AND sub_id=c.subscription_id
      AND payment_provider='stripe' AND (status='paid' OR (initial AND status='created'));
  IF NOT FOUND THEN RAISE EXCEPTION 'anchor mismatch'; END IF;
  IF c.to_plan->>'price_id'=p_price_id THEN
    IF c.state IN ('cancelled','quoted','expired') OR p_start<c.effective_at THEN RAISE EXCEPTION 'unexpected annual invoice'; END IF;
    plan:=c.to_plan;
  ELSIF c.from_plan->>'price_id'=p_price_id THEN
    IF p_start>=c.effective_at AND c.state NOT IN ('cancelled','expired') THEN RAISE EXCEPTION 'unexpected monthly invoice'; END IF;
    plan:=c.from_plan;
  ELSE RAISE EXCEPTION 'unrecognized price'; END IF;
  IF p_currency IS NULL OR plan->>'currency'<>p_currency OR (plan->>'credits')::integer<=0 THEN RAISE EXCEPTION 'invalid plan'; END IF;
  IF c.mode='immediate' AND p_price_id=c.to_plan->>'price_id' AND c.state<>'applied' AND c.invoice_id IS DISTINCT FROM p_invoice_id THEN RAISE EXCEPTION 'invoice not bound'; END IF;
  IF c.mode='immediate' AND c.invoice_id=p_invoice_id AND p_price_id=c.to_plan->>'price_id' AND p_amount_paid<>(plan->>'amount')::bigint THEN RAISE EXCEPTION 'unexpected amount'; END IF;
  IF EXISTS(SELECT 1 FROM public.phototea_orders WHERE payment_provider='stripe' AND provider_transaction_id=p_invoice_id AND NOT (initial AND order_no=c.anchor_order_no)) THEN
    RAISE EXCEPTION 'invoice already belongs to another fulfillment path';
  END IF;
  IF initial THEN
    order_id:=c.anchor_order_no;
    UPDATE public.phototea_orders SET status='paid', paid_at=p_paid_at, amount=p_amount_paid,
      sub_period_start=p_start, sub_period_end=p_end, expired_at=to_timestamp(p_end)+interval '24 hours',
      provider_transaction_id=p_invoice_id, provider_event_id=p_event_id, subscription_status='active',
      order_type='subscription_initial' WHERE order_no=order_id;
  ELSE
  order_id:='annual_invoice_'||p_invoice_id;
  INSERT INTO public.phototea_orders (
    order_no,created_at,user_uuid,user_email,amount,interval,expired_at,status,credits,currency,
    sub_id,sub_period_start,sub_period_end,product_id,product_name,valid_months,paid_at,
    payment_provider,order_type,renewal_of_order_no,provider_transaction_id,provider_event_id,subscription_status,order_detail
  ) VALUES (
    order_id,now(),c.user_uuid,anchor.user_email,p_amount_paid,plan->>'interval',to_timestamp(p_end)+interval '24 hours','paid',
    (plan->>'credits')::integer,p_currency,c.subscription_id,p_start,p_end,plan->>'product_id',plan->>'product_name',
    (plan->>'valid_months')::integer,p_paid_at,'stripe',CASE WHEN c.mode='immediate' AND c.invoice_id=p_invoice_id THEN 'subscription_upgrade' ELSE 'subscription_renewal' END,c.anchor_order_no,p_invoice_id,p_event_id,'active',
    jsonb_build_object('annual_change_id',c.id,'plan_snapshot',plan,'policy','annual_upfront_keep_old_v1')::text
  );
  END IF;
  INSERT INTO public.phototea_credits(trans_no,created_at,user_uuid,trans_type,credits,order_no,expired_at)
    VALUES('annual_credit_'||p_invoice_id,now(),c.user_uuid,'order_pay',(plan->>'credits')::integer,order_id,to_timestamp(p_end)+interval '24 hours');
  INSERT INTO public.phototea_annual_invoice_receipts(invoice_id,subscription_id,price_id,amount_paid,period_start,period_end,order_no,event_id)
    VALUES(p_invoice_id,c.subscription_id,p_price_id,p_amount_paid,p_start,p_end,order_id,p_event_id);
  IF plan->>'interval'='year' THEN
    UPDATE public.phototea_annual_changes SET state='applied',updated_at=now() WHERE id=c.id;
  END IF;
  RETURN 'created';
END $$;

COMMIT;
