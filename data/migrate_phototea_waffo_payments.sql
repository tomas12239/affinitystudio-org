-- Additive Waffo payment support for Photo Tea. Existing providers are untouched.
ALTER TABLE public.phototea_orders ADD COLUMN IF NOT EXISTS waffo_checkout_session_id text;
ALTER TABLE public.phototea_orders ADD COLUMN IF NOT EXISTS provider_payment_id text;
ALTER TABLE public.phototea_orders ADD COLUMN IF NOT EXISTS provider_charged_amount integer;
ALTER TABLE public.phototea_orders ADD COLUMN IF NOT EXISTS provider_period_number integer;
ALTER TABLE public.phototea_orders ADD COLUMN IF NOT EXISTS provider_order_id text;
ALTER TABLE public.phototea_orders ADD COLUMN IF NOT EXISTS refund_status text;

CREATE UNIQUE INDEX IF NOT EXISTS phototea_orders_provider_payment_id_unique
  ON public.phototea_orders (provider_payment_id)
  WHERE provider_payment_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS phototea_orders_waffo_session_unique
  ON public.phototea_orders (waffo_checkout_session_id)
  WHERE waffo_checkout_session_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.phototea_waffo_webhook_events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  order_no text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.phototea_waffo_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phototea_waffo_webhook_events FROM anon, authenticated;
GRANT ALL ON public.phototea_waffo_webhook_events TO service_role;

CREATE OR REPLACE FUNCTION public.phototea_waffo_apply_payment(
  p_initial_order_no text,
  p_payment_id text,
  p_event_id text,
  p_event_type text,
  p_provider_order_id text,
  p_amount integer,
  p_charged_amount integer,
  p_currency text,
  p_paid_at timestamptz,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_period_number integer
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_initial public.phototea_orders%ROWTYPE;
  v_order_no text;
  v_existing text;
BEGIN
  IF p_payment_id IS NULL OR length(p_payment_id) < 4 OR
     p_event_id IS NULL OR length(p_event_id) < 4 OR
     p_paid_at IS NULL OR p_amount IS NULL OR p_charged_amount IS NULL OR
     p_charged_amount <= 0 OR p_currency IS NULL THEN
    RAISE EXCEPTION 'Incomplete Waffo payment event';
  END IF;

  SELECT * INTO v_initial FROM public.phototea_orders
    WHERE order_no = p_initial_order_no FOR UPDATE;
  IF NOT FOUND OR v_initial.payment_provider IS DISTINCT FROM 'waffo' THEN
    RAISE EXCEPTION 'Waffo order not found';
  END IF;
  IF v_initial.amount <> p_amount OR lower(v_initial.currency) <> lower(p_currency) THEN
    RAISE EXCEPTION 'Waffo payment amount or currency mismatch';
  END IF;

  SELECT order_no INTO v_existing FROM public.phototea_waffo_webhook_events
    WHERE event_id = p_event_id;
  IF FOUND THEN RETURN v_existing; END IF;
  SELECT order_no INTO v_existing FROM public.phototea_orders
    WHERE provider_payment_id = p_payment_id;
  IF FOUND THEN
    INSERT INTO public.phototea_waffo_webhook_events(event_id, event_type, order_no)
      VALUES (p_event_id, p_event_type, v_existing)
      ON CONFLICT (event_id) DO NOTHING;
    RETURN v_existing;
  END IF;

  IF v_initial.status = 'paid' AND v_initial.interval IN ('month', 'year') THEN
    IF p_period_number = 1 OR (
      p_period_number IS NULL AND coalesce(v_initial.sub_times, 0) = 1 AND
      coalesce(p_period_start, p_paid_at) <
        coalesce(to_timestamp(v_initial.sub_period_end), v_initial.expired_at) - interval '2 days'
    ) THEN
      INSERT INTO public.phototea_waffo_webhook_events(event_id, event_type, order_no)
        VALUES (p_event_id, p_event_type, v_initial.order_no)
        ON CONFLICT (event_id) DO NOTHING;
      RETURN v_initial.order_no;
    END IF;
  END IF;

  IF v_initial.status = 'created' THEN
    v_order_no := v_initial.order_no;
    UPDATE public.phototea_orders SET
      status = 'paid',
      paid_at = p_paid_at,
      paid_email = user_email,
      paid_detail = json_build_object('waffoEventId', p_event_id, 'paymentId', p_payment_id)::text,
      provider_payment_id = p_payment_id,
      provider_transaction_id = p_payment_id,
      provider_event_id = p_event_id,
      provider_charged_amount = p_charged_amount,
      provider_period_number = p_period_number,
      provider_order_id = p_provider_order_id,
      sub_id = CASE WHEN interval IN ('month', 'year') THEN p_provider_order_id ELSE sub_id END,
      sub_times = CASE WHEN interval IN ('month', 'year') THEN 1 ELSE sub_times END,
      subscription_status = CASE WHEN interval IN ('month', 'year') THEN 'active' ELSE subscription_status END,
      sub_period_start = CASE WHEN p_period_start IS NOT NULL THEN extract(epoch FROM p_period_start)::integer ELSE sub_period_start END,
      sub_period_end = CASE WHEN p_period_end IS NOT NULL THEN extract(epoch FROM p_period_end)::integer ELSE sub_period_end END,
      expired_at = coalesce(p_period_end, expired_at)
      WHERE order_no = v_order_no;
  ELSE
    IF v_initial.interval NOT IN ('month', 'year') OR v_initial.status <> 'paid' OR
       p_event_type <> 'subscription.payment_succeeded' THEN
      RAISE EXCEPTION 'Invalid renewal order';
    END IF;
    IF p_period_start IS NULL OR p_period_end IS NULL OR p_period_end <= p_period_start THEN
      RAISE EXCEPTION 'Invalid renewal period';
    END IF;
    IF v_initial.sub_period_end IS NOT NULL AND
       p_period_start < to_timestamp(v_initial.sub_period_end) - interval '2 days' AND
       NOT (p_period_number > coalesce(v_initial.sub_times, 1) AND
         date_trunc('second', p_period_end) = to_timestamp(v_initial.sub_period_end)) THEN
      RAISE EXCEPTION 'Renewal period overlaps initial period';
    END IF;
    v_order_no := 'waffo-renewal-' || p_payment_id;
    INSERT INTO public.phototea_orders (
      order_no, created_at, user_uuid, user_email, amount, interval, expired_at,
      status, credits, currency, sub_id, sub_period_start, sub_period_end,
      sub_times, product_id, product_name, valid_months, order_detail, paid_at,
      paid_email, paid_detail, payment_provider, provider_payment_id,
      provider_transaction_id, provider_event_id, provider_charged_amount,
      provider_period_number, provider_order_id, subscription_status,
      renewal_of_order_no, order_type
    ) VALUES (
      v_order_no, p_paid_at, v_initial.user_uuid, v_initial.user_email,
      p_amount, v_initial.interval, p_period_end, 'paid', v_initial.credits,
      v_initial.currency, coalesce(p_provider_order_id, v_initial.sub_id),
      extract(epoch FROM p_period_start)::integer,
      extract(epoch FROM p_period_end)::integer,
      1, v_initial.product_id, v_initial.product_name, v_initial.valid_months,
      json_build_object('provider', 'waffo', 'renewalOf', v_initial.order_no)::text,
      p_paid_at, v_initial.user_email,
      json_build_object('waffoEventId', p_event_id, 'paymentId', p_payment_id)::text,
      'waffo', p_payment_id, p_payment_id, p_event_id, p_charged_amount,
      p_period_number, coalesce(p_provider_order_id, v_initial.provider_order_id),
      'active', v_initial.order_no, 'subscription_renewal'
    );
    UPDATE public.phototea_orders SET
      sub_times = coalesce(sub_times, 1) + 1,
      sub_period_start = extract(epoch FROM p_period_start)::integer,
      sub_period_end = extract(epoch FROM p_period_end)::integer,
      expired_at = p_period_end,
      subscription_status = 'active'
      WHERE order_no = v_initial.order_no;
  END IF;

  INSERT INTO public.phototea_credits (
    trans_no, created_at, user_uuid, trans_type, credits, order_no, expired_at
  ) VALUES (
    CASE WHEN v_order_no = v_initial.order_no
      THEN 'waffo-order:' || v_order_no
      ELSE 'waffo-payment:' || p_payment_id END,
    p_paid_at, v_initial.user_uuid, 'order_pay', v_initial.credits, v_order_no,
    CASE WHEN v_initial.interval = 'one-time' THEN v_initial.expired_at
      ELSE coalesce(p_period_end, v_initial.expired_at) END
  ) ON CONFLICT (trans_no) DO NOTHING;

  INSERT INTO public.phototea_waffo_webhook_events(event_id, event_type, order_no)
    VALUES (p_event_id, p_event_type, v_order_no);
  RETURN v_order_no;
END;
$$;

REVOKE ALL ON FUNCTION public.phototea_waffo_apply_payment(
  text, text, text, text, text, integer, integer, text,
  timestamptz, timestamptz, timestamptz, integer
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.phototea_waffo_apply_payment(
  text, text, text, text, text, integer, integer, text,
  timestamptz, timestamptz, timestamptz, integer
) TO service_role;

CREATE OR REPLACE FUNCTION public.phototea_waffo_reconcile_subscription_period(
  p_initial_order_no text,
  p_period_number integer,
  p_period_start timestamptz,
  p_period_end timestamptz
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_initial public.phototea_orders%ROWTYPE;
BEGIN
  IF p_period_number IS NULL OR p_period_number < 1 OR
     p_period_start IS NULL OR p_period_end IS NULL OR p_period_end <= p_period_start THEN
    RAISE EXCEPTION 'Invalid Waffo subscription period';
  END IF;
  SELECT * INTO v_initial FROM public.phototea_orders
    WHERE order_no = p_initial_order_no FOR UPDATE;
  IF NOT FOUND OR v_initial.payment_provider IS DISTINCT FROM 'waffo' OR
     v_initial.interval NOT IN ('month', 'year') THEN
    RAISE EXCEPTION 'Waffo subscription not found';
  END IF;
  IF p_period_number >= coalesce(v_initial.sub_times, 0) THEN
    UPDATE public.phototea_orders SET
      sub_period_start = extract(epoch FROM p_period_start)::integer,
      sub_period_end = extract(epoch FROM p_period_end)::integer,
      expired_at = p_period_end
      WHERE order_no = p_initial_order_no;
  END IF;
  UPDATE public.phototea_orders SET
    sub_period_start = extract(epoch FROM p_period_start)::integer,
    sub_period_end = extract(epoch FROM p_period_end)::integer,
    expired_at = p_period_end
    WHERE renewal_of_order_no = p_initial_order_no AND
      provider_period_number = p_period_number AND payment_provider = 'waffo';
  UPDATE public.phototea_credits AS c SET expired_at = p_period_end
    FROM public.phototea_orders AS o
    WHERE c.order_no = o.order_no AND c.trans_type = 'order_pay' AND
      o.renewal_of_order_no = p_initial_order_no AND
      o.provider_period_number = p_period_number AND o.payment_provider = 'waffo';
END;
$$;

REVOKE ALL ON FUNCTION public.phototea_waffo_reconcile_subscription_period(
  text, integer, timestamptz, timestamptz
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.phototea_waffo_reconcile_subscription_period(
  text, integer, timestamptz, timestamptz
) TO service_role;

CREATE OR REPLACE FUNCTION public.phototea_waffo_apply_full_refund(
  p_payment_id text,
  p_event_id text,
  p_amount integer,
  p_currency text,
  p_refunded_at timestamptz
) RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.phototea_orders%ROWTYPE;
  v_existing text;
BEGIN
  IF p_payment_id IS NULL OR p_event_id IS NULL OR p_refunded_at IS NULL THEN
    RAISE EXCEPTION 'Incomplete Waffo refund event';
  END IF;
  SELECT order_no INTO v_existing FROM public.phototea_waffo_webhook_events
    WHERE event_id = p_event_id;
  IF FOUND THEN RETURN v_existing; END IF;
  SELECT * INTO v_order FROM public.phototea_orders
    WHERE provider_payment_id = p_payment_id FOR UPDATE;
  IF NOT FOUND OR v_order.payment_provider IS DISTINCT FROM 'waffo' OR
     v_order.status <> 'paid' THEN
    RAISE EXCEPTION 'Waffo payment not found for refund';
  END IF;
  IF coalesce(v_order.provider_charged_amount, v_order.amount) <> p_amount OR
     lower(v_order.currency) <> lower(p_currency) THEN
    RAISE EXCEPTION 'Partial or mismatched Waffo refund requires manual review';
  END IF;
  INSERT INTO public.phototea_credits (
    trans_no, created_at, user_uuid, trans_type, credits, order_no, expired_at
  ) VALUES (
    'waffo-refund:' || p_payment_id, p_refunded_at, v_order.user_uuid,
    'payment_refund', -v_order.credits, v_order.order_no, v_order.expired_at
  ) ON CONFLICT (trans_no) DO NOTHING;
  UPDATE public.phototea_orders SET refund_status = 'succeeded'
    WHERE order_no = v_order.order_no;
  INSERT INTO public.phototea_waffo_webhook_events(event_id, event_type, order_no)
    VALUES (p_event_id, 'refund.succeeded', v_order.order_no);
  RETURN v_order.order_no;
END;
$$;

REVOKE ALL ON FUNCTION public.phototea_waffo_apply_full_refund(
  text, text, integer, text, timestamptz
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.phototea_waffo_apply_full_refund(
  text, text, integer, text, timestamptz
) TO service_role;
