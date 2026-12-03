-- Rebuild the spendable balance from credit grants and their consumption order.
-- Generation debits historically received a one-year expiry even when they
-- consumed a monthly grant. Summing rows by their own expiry lets those debits
-- survive the grant and offset the next renewal.
CREATE OR REPLACE FUNCTION public.phototea_effective_credit_balance(
  p_user_uuid TEXT,
  p_at TIMESTAMPTZ DEFAULT pg_catalog.now()
) RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_row RECORD;
  v_expiries TIMESTAMPTZ[] := ARRAY[]::TIMESTAMPTZ[];
  v_remaining NUMERIC[] := ARRAY[]::NUMERIC[];
  v_debt NUMERIC := 0;
  v_amount NUMERIC;
  v_pick INTEGER;
  v_take NUMERIC;
  v_balance NUMERIC := 0;
  v_i INTEGER;
  v_allocations JSONB := '{}'::JSONB;
  v_parts JSONB;
  v_part JSONB;
  v_index INTEGER;
BEGIN
  -- Match each refund to the debit lot(s) it reverses. Replaying both at their
  -- actual timestamps preserves allocation when other generations intervened.
  FOR v_row IN
    SELECT c.trans_no, c.created_at, c.credits, c.expired_at,
           COALESCE(g.credit_trans_no, CASE WHEN c.trans_no LIKE 'generation_refund:video:%' THEN 'video-reserve:' || pg_catalog.substr(c.trans_no, pg_catalog.length('generation_refund:video:') + 1) END) AS refund_debit
    FROM public.phototea_credits AS c
    LEFT JOIN public.phototea_image_generations AS g
      ON g.user_uuid = c.user_uuid
     AND g.refund_trans_no = c.trans_no
    WHERE c.user_uuid = p_user_uuid
      AND c.created_at <= p_at
      -- Temporary customer restorations keep the legacy SUM-based guard usable
      -- before this migration is installed; replay must never count them twice.
      AND c.trans_type <> 'legacy_balance_bridge'
    ORDER BY c.created_at, c.id
  LOOP
    IF v_row.credits > 0 THEN
      v_amount := v_row.credits;
      IF v_row.refund_debit IS NOT NULL
        AND v_allocations ? v_row.refund_debit THEN
        v_parts := v_allocations -> v_row.refund_debit;
        FOR v_part IN SELECT value FROM pg_catalog.jsonb_array_elements(v_parts) LOOP
          v_index := (v_part ->> 0)::INTEGER;
          v_take := LEAST(v_amount, (v_part ->> 1)::NUMERIC);
          v_remaining[v_index] := v_remaining[v_index] + v_take;
          v_amount := v_amount - v_take;
          EXIT WHEN v_amount <= 0;
        END LOOP;
      END IF;
      IF v_debt > 0 THEN
        v_take := LEAST(v_amount, v_debt);
        v_debt := v_debt - v_take;
        v_amount := v_amount - v_take;
      END IF;
      IF v_amount > 0 AND COALESCE(v_row.expired_at, 'infinity'::TIMESTAMPTZ) >= v_row.created_at THEN
        v_expiries := pg_catalog.array_append(v_expiries, COALESCE(v_row.expired_at, 'infinity'::TIMESTAMPTZ));
        v_remaining := pg_catalog.array_append(v_remaining, v_amount);
      END IF;
    ELSIF v_row.credits < 0 THEN
      v_amount := -v_row.credits;
      v_parts := '[]'::JSONB;
      WHILE v_amount > 0 LOOP
        v_pick := NULL;
        FOR v_i IN 1..COALESCE(pg_catalog.array_length(v_expiries, 1), 0) LOOP
          IF v_remaining[v_i] > 0
            AND v_expiries[v_i] >= v_row.created_at
            AND (v_pick IS NULL OR v_expiries[v_i] < v_expiries[v_pick]) THEN
            v_pick := v_i;
          END IF;
        END LOOP;
        IF v_pick IS NULL THEN
          v_debt := v_debt + v_amount;
          EXIT;
        END IF;
        v_take := LEAST(v_amount, v_remaining[v_pick]);
        v_remaining[v_pick] := v_remaining[v_pick] - v_take;
        v_amount := v_amount - v_take;
        v_parts := v_parts || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_array(v_pick, v_take)
        );
      END LOOP;
      v_allocations := pg_catalog.jsonb_set(
        v_allocations, ARRAY[v_row.trans_no], v_parts, TRUE
      );
    END IF;
  END LOOP;

  FOR v_i IN 1..COALESCE(pg_catalog.array_length(v_expiries, 1), 0) LOOP
    IF v_expiries[v_i] >= p_at THEN
      v_balance := v_balance + v_remaining[v_i];
    END IF;
  END LOOP;
  -- Never reduce the balance already exposed by the legacy ledger. Some
  -- historical refunds have independent expiry and need separate reconciliation.
  RETURN GREATEST(
    v_balance - v_debt,
    COALESCE((SELECT pg_catalog.sum(c.credits)
              FROM public.phototea_credits AS c
              WHERE c.user_uuid = p_user_uuid
                AND c.created_at <= p_at
                AND c.expired_at >= p_at), 0),
    0
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.phototea_effective_credit_balance(TEXT, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.phototea_effective_credit_balance(TEXT, TIMESTAMPTZ)
  TO service_role;

-- Use the same lot-aware balance when reserving image/video credits.
CREATE OR REPLACE FUNCTION public.phototea_consume_generation_credit(
  p_user_uuid TEXT,
  p_trans_no TEXT,
  p_credits INTEGER,
  p_expired_at TIMESTAMPTZ
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
DECLARE
  v_available NUMERIC;
BEGIN
  IF COALESCE(p_user_uuid, '') = '' OR COALESCE(p_trans_no, '') = ''
     OR p_credits IS NULL OR p_credits <= 0 THEN
    RAISE EXCEPTION 'invalid_credit_reservation';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_uuid));
  IF EXISTS (SELECT 1 FROM public.phototea_credits WHERE trans_no = p_trans_no) THEN
    RETURN TRUE;
  END IF;
  v_available := public.phototea_effective_credit_balance(p_user_uuid);
  IF v_available < p_credits THEN
    RETURN FALSE;
  END IF;
  INSERT INTO public.phototea_credits
    (trans_no, created_at, user_uuid, trans_type, credits, order_no, expired_at)
  VALUES
    (p_trans_no, pg_catalog.now(), p_user_uuid, 'generate', -p_credits, '', p_expired_at);
  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.phototea_consume_generation_credit(TEXT, TEXT, INTEGER, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.phototea_consume_generation_credit(TEXT, TEXT, INTEGER, TIMESTAMPTZ)
  TO service_role;

-- Legacy non-generation debits (and older video paths) must not bypass the
-- corrected balance check or race with a concurrent reservation.
CREATE OR REPLACE FUNCTION public.phototea_consume_credits(
  p_user_uuid TEXT,
  p_trans_no TEXT,
  p_trans_type TEXT,
  p_credits INTEGER
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
BEGIN
  IF COALESCE(p_user_uuid, '') = '' OR COALESCE(p_trans_no, '') = ''
     OR COALESCE(p_trans_type, '') = '' OR p_credits IS NULL OR p_credits <= 0 THEN
    RAISE EXCEPTION 'invalid_credit_reservation';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_user_uuid));
  IF EXISTS (SELECT 1 FROM public.phototea_credits WHERE trans_no = p_trans_no) THEN
    RETURN TRUE;
  END IF;
  IF public.phototea_effective_credit_balance(p_user_uuid) < p_credits THEN
    RETURN FALSE;
  END IF;
  INSERT INTO public.phototea_credits
    (trans_no, created_at, user_uuid, trans_type, credits, order_no, expired_at)
  VALUES
    (p_trans_no, pg_catalog.now(), p_user_uuid, p_trans_type, -p_credits, '', pg_catalog.now() + INTERVAL '1 year');
  RETURN TRUE;
END;
$function$;

REVOKE ALL ON FUNCTION public.phototea_consume_credits(TEXT, TEXT, TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.phototea_consume_credits(TEXT, TEXT, TEXT, INTEGER)
  TO service_role;
