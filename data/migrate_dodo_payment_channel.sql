-- Photo Tea Stripe, PayPal, and Dodo subscription renewal fulfillment.
-- Run this manually in the Supabase SQL editor before deploying the webhook code.

ALTER TABLE public.phototea_orders
  ADD COLUMN IF NOT EXISTS dodo_checkout_session_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS dodo_payment_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS dodo_status VARCHAR(32);

ALTER TABLE public.phototea_orders
  ADD COLUMN IF NOT EXISTS order_type VARCHAR(32),
  ADD COLUMN IF NOT EXISTS renewal_of_order_no VARCHAR(255),
  ADD COLUMN IF NOT EXISTS provider_transaction_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS provider_event_id VARCHAR(255);

CREATE INDEX IF NOT EXISTS idx_phototea_orders_subscription_latest
ON public.phototea_orders(sub_id, created_at DESC)
WHERE sub_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_phototea_orders_provider_transaction
ON public.phototea_orders(payment_provider, provider_transaction_id)
WHERE provider_transaction_id IS NOT NULL;

-- This intentionally applies only to positive credits issued for an order payment.
-- If this statement reports duplicates, investigate and clean them before retrying.
CREATE UNIQUE INDEX IF NOT EXISTS uq_phototea_credits_positive_order_payment
ON public.phototea_credits(order_no)
WHERE trans_type = 'order_pay' AND credits > 0;

CREATE TABLE IF NOT EXISTS public.phototea_payment_webhook_events (
  id BIGSERIAL PRIMARY KEY,
  provider VARCHAR(20) NOT NULL,
  event_id VARCHAR(255) NOT NULL,
  event_type VARCHAR(100) NOT NULL,
  transaction_id VARCHAR(255),
  subscription_id VARCHAR(255),
  status VARCHAR(20) NOT NULL DEFAULT 'received',
  error_message TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  UNIQUE(provider, event_id)
);

ALTER TABLE public.phototea_payment_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.phototea_payment_webhook_events
FROM anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_phototea_payment_webhook_events_transaction
ON public.phototea_payment_webhook_events(provider, transaction_id)
WHERE transaction_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.phototea_fulfill_subscription_renewal(
  p_provider TEXT,
  p_event_id TEXT,
  p_event_type TEXT,
  p_transaction_id TEXT,
  p_subscription_id TEXT,
  p_anchor_order_no TEXT,
  p_amount INTEGER,
  p_currency TEXT,
  p_paid_at TIMESTAMPTZ,
  p_period_start BIGINT,
  p_period_end BIGINT,
  p_expired_at TIMESTAMPTZ,
  p_paid_detail TEXT
)
RETURNS TABLE(
  result TEXT,
  renewal_order_no TEXT,
  credits_granted INTEGER,
  transaction_id TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_anchor public.phototea_orders%ROWTYPE;
  v_existing public.phototea_orders%ROWTYPE;
  v_order_no TEXT;
  v_credit_trans_no TEXT;
  v_sub_times INTEGER;
  v_event_transaction_id TEXT;
  v_event_subscription_id TEXT;
BEGIN
  IF p_provider NOT IN ('stripe', 'paypal', 'dodo') THEN
    RAISE EXCEPTION 'unsupported payment provider: %', p_provider;
  END IF;
  IF COALESCE(p_event_id, '') = ''
    OR COALESCE(p_transaction_id, '') = ''
    OR COALESCE(p_subscription_id, '') = '' THEN
    RAISE EXCEPTION 'event, transaction and subscription ids are required';
  END IF;
  IF p_amount < 0 OR COALESCE(p_currency, '') = '' THEN
    RAISE EXCEPTION 'invalid renewal amount or currency';
  END IF;
  IF p_expired_at IS NULL THEN
    RAISE EXCEPTION 'renewal expiry is required';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_provider || ':' || p_transaction_id, 0)
  );

  INSERT INTO public.phototea_payment_webhook_events (
    provider,
    event_id,
    event_type,
    transaction_id,
    subscription_id,
    status
  )
  VALUES (
    p_provider,
    p_event_id,
    p_event_type,
    p_transaction_id,
    p_subscription_id,
    'received'
  )
  ON CONFLICT (provider, event_id) DO NOTHING;

  SELECT e.transaction_id, e.subscription_id
  INTO v_event_transaction_id, v_event_subscription_id
  FROM public.phototea_payment_webhook_events AS e
  WHERE e.provider = p_provider AND e.event_id = p_event_id
  FOR UPDATE;

  IF COALESCE(v_event_transaction_id, '') <> p_transaction_id
    OR COALESCE(v_event_subscription_id, '') <> p_subscription_id THEN
    RAISE EXCEPTION 'webhook event conflicts with a different payment';
  END IF;

  SELECT o.*
  INTO v_existing
  FROM public.phototea_orders AS o
  WHERE o.payment_provider = p_provider
    AND o.provider_transaction_id = p_transaction_id
  LIMIT 1;

  IF FOUND THEN
    IF COALESCE(v_existing.sub_id, '') <> p_subscription_id
      OR LOWER(COALESCE(v_existing.currency, '')) <> LOWER(p_currency)
      OR v_existing.amount <> p_amount THEN
      RAISE EXCEPTION 'provider transaction conflicts with existing order';
    END IF;

    UPDATE public.phototea_payment_webhook_events
    SET status = 'processed',
        processed_at = pg_catalog.now(),
        error_message = NULL
    WHERE provider = p_provider AND event_id = p_event_id;

    result := 'duplicate';
    renewal_order_no := v_existing.order_no;
    credits_granted := 0;
    transaction_id := p_transaction_id;
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT o.*
  INTO v_anchor
  FROM public.phototea_orders AS o
  WHERE o.order_no = p_anchor_order_no
    AND o.sub_id = p_subscription_id
    AND o.payment_provider = p_provider
    AND COALESCE(o.order_type, 'subscription_initial') <> 'subscription_renewal'
  FOR UPDATE;

  IF NOT FOUND THEN
    SELECT o.*
    INTO v_anchor
    FROM public.phototea_orders AS o
    WHERE o.sub_id = p_subscription_id
      AND o.payment_provider = p_provider
      AND COALESCE(o.order_type, 'subscription_initial') <> 'subscription_renewal'
    ORDER BY o.created_at ASC
    LIMIT 1
    FOR UPDATE;
  END IF;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'subscription anchor order not found';
  END IF;
  IF v_anchor.status <> 'paid' THEN
    RAISE EXCEPTION 'subscription anchor order is not paid';
  END IF;
  IF LOWER(COALESCE(v_anchor.currency, '')) <> LOWER(p_currency) THEN
    RAISE EXCEPTION 'renewal currency does not match anchor order';
  END IF;

  v_order_no :=
    'renewal_' || p_provider || '_' ||
    pg_catalog.md5(p_provider || ':' || p_transaction_id);
  v_credit_trans_no :=
    'renewal_credit_' || p_provider || '_' ||
    pg_catalog.md5(p_provider || ':' || p_transaction_id);

  SELECT COUNT(*)::INTEGER + 1
  INTO v_sub_times
  FROM public.phototea_orders AS o
  WHERE o.sub_id = p_subscription_id
    AND o.payment_provider = p_provider
    AND o.status = 'paid';

  UPDATE public.phototea_orders
  SET subscription_status = 'renewed'
  WHERE id = (
    SELECT o.id
    FROM public.phototea_orders AS o
    WHERE o.sub_id = p_subscription_id
      AND o.payment_provider = p_provider
      AND o.status = 'paid'
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT 1
  );

  INSERT INTO public.phototea_orders (
    order_no,
    created_at,
    user_uuid,
    user_email,
    amount,
    interval,
    expired_at,
    status,
    payment_provider,
    paypal_status,
    credits,
    currency,
    sub_id,
    sub_interval_count,
    sub_cycle_anchor,
    sub_period_start,
    sub_period_end,
    sub_times,
    product_id,
    product_name,
    valid_months,
    order_detail,
    paid_at,
    paid_email,
    paid_detail,
    order_type,
    renewal_of_order_no,
    provider_transaction_id,
    provider_event_id,
    subscription_status,
    cancel_at_period_end
  )
  VALUES (
    v_order_no,
    p_paid_at,
    v_anchor.user_uuid,
    v_anchor.user_email,
    p_amount,
    v_anchor.interval,
    p_expired_at,
    'paid',
    p_provider,
    CASE WHEN p_provider = 'paypal' THEN 'COMPLETED' ELSE NULL END,
    v_anchor.credits,
    LOWER(p_currency),
    p_subscription_id,
    COALESCE(v_anchor.sub_interval_count, 1),
    v_anchor.sub_cycle_anchor,
    p_period_start,
    p_period_end,
    v_sub_times,
    v_anchor.product_id,
    v_anchor.product_name,
    v_anchor.valid_months,
    pg_catalog.jsonb_build_object(
      'kind', 'subscription_renewal',
      'provider', p_provider,
      'provider_transaction_id', p_transaction_id,
      'provider_event_id', p_event_id,
      'anchor_order_no', v_anchor.order_no
    )::TEXT,
    p_paid_at,
    COALESCE(v_anchor.paid_email, v_anchor.user_email),
    p_paid_detail,
    'subscription_renewal',
    v_anchor.order_no,
    p_transaction_id,
    p_event_id,
    'active',
    FALSE
  );

  IF v_anchor.credits > 0 THEN
    INSERT INTO public.phototea_credits (
      trans_no,
      created_at,
      user_uuid,
      trans_type,
      credits,
      order_no,
      expired_at
    )
    VALUES (
      v_credit_trans_no,
      p_paid_at,
      v_anchor.user_uuid,
      'order_pay',
      v_anchor.credits,
      v_order_no,
      p_expired_at
    );
  END IF;

  UPDATE public.phototea_payment_webhook_events
  SET status = 'processed',
      processed_at = pg_catalog.now(),
      error_message = NULL
  WHERE provider = p_provider AND event_id = p_event_id;

  result := 'created';
  renewal_order_no := v_order_no;
  credits_granted := GREATEST(v_anchor.credits, 0);
  transaction_id := p_transaction_id;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.phototea_record_subscription_initial_payment(
  p_provider TEXT,
  p_event_id TEXT,
  p_event_type TEXT,
  p_transaction_id TEXT,
  p_subscription_id TEXT,
  p_anchor_order_no TEXT,
  p_amount INTEGER,
  p_currency TEXT,
  p_paid_at TIMESTAMPTZ,
  p_period_start BIGINT,
  p_period_end BIGINT,
  p_expired_at TIMESTAMPTZ,
  p_paid_detail TEXT
)
RETURNS TABLE(
  result TEXT,
  renewal_order_no TEXT,
  credits_granted INTEGER,
  transaction_id TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_anchor public.phototea_orders%ROWTYPE;
  v_existing public.phototea_orders%ROWTYPE;
  v_credit_inserted INTEGER := 0;
  v_event_transaction_id TEXT;
  v_event_subscription_id TEXT;
BEGIN
  IF p_provider NOT IN ('paypal', 'dodo') THEN
    RAISE EXCEPTION 'unsupported initial payment provider';
  END IF;
  IF COALESCE(p_event_id, '') = ''
    OR COALESCE(p_transaction_id, '') = ''
    OR COALESCE(p_subscription_id, '') = ''
    OR COALESCE(p_anchor_order_no, '') = '' THEN
    RAISE EXCEPTION 'event, transaction, subscription and anchor ids are required';
  END IF;
  IF p_amount < 0 OR COALESCE(p_currency, '') = '' OR p_expired_at IS NULL THEN
    RAISE EXCEPTION 'invalid initial subscription payment';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_provider || ':' || p_transaction_id, 0)
  );

  INSERT INTO public.phototea_payment_webhook_events (
    provider,
    event_id,
    event_type,
    transaction_id,
    subscription_id,
    status
  )
  VALUES (
    p_provider,
    p_event_id,
    p_event_type,
    p_transaction_id,
    p_subscription_id,
    'received'
  )
  ON CONFLICT (provider, event_id) DO NOTHING;

  SELECT e.transaction_id, e.subscription_id
  INTO v_event_transaction_id, v_event_subscription_id
  FROM public.phototea_payment_webhook_events AS e
  WHERE e.provider = p_provider AND e.event_id = p_event_id
  FOR UPDATE;

  IF COALESCE(v_event_transaction_id, '') <> p_transaction_id
    OR COALESCE(v_event_subscription_id, '') <> p_subscription_id THEN
    RAISE EXCEPTION 'webhook event conflicts with a different payment';
  END IF;

  SELECT o.*
  INTO v_existing
  FROM public.phototea_orders AS o
  WHERE o.payment_provider = p_provider
    AND o.provider_transaction_id = p_transaction_id
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.order_no <> p_anchor_order_no
      OR COALESCE(v_existing.sub_id, '') <> p_subscription_id
      OR LOWER(COALESCE(v_existing.currency, '')) <> LOWER(p_currency)
      OR v_existing.amount <> p_amount THEN
      RAISE EXCEPTION 'initial provider transaction conflicts with existing order';
    END IF;

    UPDATE public.phototea_payment_webhook_events
    SET status = 'processed',
        processed_at = pg_catalog.now(),
        error_message = NULL
    WHERE provider = p_provider AND event_id = p_event_id;

    result := 'duplicate';
    renewal_order_no := v_existing.order_no;
    credits_granted := 0;
    transaction_id := p_transaction_id;
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT o.*
  INTO v_anchor
  FROM public.phototea_orders AS o
  WHERE o.order_no = p_anchor_order_no
    AND o.payment_provider = p_provider
    AND COALESCE(o.order_type, 'subscription_initial') <> 'subscription_renewal'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'initial subscription order not found';
  END IF;
  IF v_anchor.sub_id IS NOT NULL AND v_anchor.sub_id <> p_subscription_id THEN
    RAISE EXCEPTION 'initial order belongs to another subscription';
  END IF;
  IF v_anchor.provider_transaction_id IS NOT NULL
    AND v_anchor.provider_transaction_id <> p_transaction_id THEN
    RAISE EXCEPTION 'initial order already has a different transaction';
  END IF;
  IF v_anchor.status NOT IN ('created', 'paid') THEN
    RAISE EXCEPTION 'initial subscription order has invalid status';
  END IF;
  IF LOWER(COALESCE(v_anchor.currency, '')) <> LOWER(p_currency)
    OR v_anchor.amount <> p_amount THEN
    RAISE EXCEPTION 'initial subscription amount or currency mismatch';
  END IF;

  UPDATE public.phototea_orders
  SET status = 'paid',
      amount = p_amount,
      currency = LOWER(p_currency),
      paid_at = COALESCE(paid_at, p_paid_at),
      paid_email = COALESCE(NULLIF(paid_email, ''), user_email),
      paid_detail = p_paid_detail,
      expired_at = p_expired_at,
      sub_id = p_subscription_id,
      sub_period_start = COALESCE(p_period_start, sub_period_start),
      sub_period_end = COALESCE(p_period_end, sub_period_end),
      order_type = 'subscription_initial',
      provider_transaction_id = p_transaction_id,
      provider_event_id = p_event_id,
      paypal_status = 'COMPLETED',
      subscription_status = 'active',
      cancel_at_period_end = FALSE
  WHERE id = v_anchor.id;

  IF v_anchor.credits > 0 THEN
    INSERT INTO public.phototea_credits (
      trans_no,
      created_at,
      user_uuid,
      trans_type,
      credits,
      order_no,
      expired_at
    )
    VALUES (
      'initial_credit_paypal_' ||
        pg_catalog.md5(p_provider || ':' || p_transaction_id),
      p_paid_at,
      v_anchor.user_uuid,
      'order_pay',
      v_anchor.credits,
      v_anchor.order_no,
      p_expired_at
    )
    ON CONFLICT DO NOTHING;

    GET DIAGNOSTICS v_credit_inserted = ROW_COUNT;

    UPDATE public.phototea_credits
    SET expired_at = p_expired_at
    WHERE order_no = v_anchor.order_no
      AND trans_type = 'order_pay'
      AND credits > 0;
  END IF;

  UPDATE public.phototea_payment_webhook_events
  SET status = 'processed',
      processed_at = pg_catalog.now(),
      error_message = NULL
  WHERE provider = p_provider AND event_id = p_event_id;

  result := CASE WHEN v_credit_inserted > 0 OR v_anchor.status = 'created'
    THEN 'created'
    ELSE 'duplicate'
  END;
  renewal_order_no := v_anchor.order_no;
  credits_granted := CASE WHEN v_credit_inserted > 0 THEN v_anchor.credits ELSE 0 END;
  transaction_id := p_transaction_id;
  RETURN NEXT;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.phototea_fulfill_subscription_renewal(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ,
  BIGINT, BIGINT, TIMESTAMPTZ, TEXT
) FROM PUBLIC;

REVOKE EXECUTE ON FUNCTION public.phototea_fulfill_subscription_renewal(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ,
  BIGINT, BIGINT, TIMESTAMPTZ, TEXT
) FROM anon;

REVOKE EXECUTE ON FUNCTION public.phototea_fulfill_subscription_renewal(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ,
  BIGINT, BIGINT, TIMESTAMPTZ, TEXT
) FROM authenticated;

GRANT EXECUTE ON FUNCTION public.phototea_fulfill_subscription_renewal(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ,
  BIGINT, BIGINT, TIMESTAMPTZ, TEXT
) TO service_role;

REVOKE EXECUTE ON FUNCTION public.phototea_record_subscription_initial_payment(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ,
  BIGINT, BIGINT, TIMESTAMPTZ, TEXT
) FROM PUBLIC;

REVOKE EXECUTE ON FUNCTION public.phototea_record_subscription_initial_payment(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ,
  BIGINT, BIGINT, TIMESTAMPTZ, TEXT
) FROM anon;

REVOKE EXECUTE ON FUNCTION public.phototea_record_subscription_initial_payment(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ,
  BIGINT, BIGINT, TIMESTAMPTZ, TEXT
) FROM authenticated;

GRANT EXECUTE ON FUNCTION public.phototea_record_subscription_initial_payment(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, TIMESTAMPTZ,
  BIGINT, BIGINT, TIMESTAMPTZ, TEXT
) TO service_role;
