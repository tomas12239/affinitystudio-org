-- Prevent every current and future application sharing this credits table from
-- granting paid-order credits more than once.
--
-- This deliberately uses a trigger instead of a UNIQUE index because historical
-- duplicate order_pay rows already exist. A unique index would fail to build
-- until those historical ledger rows were reconciled.

CREATE OR REPLACE FUNCTION public.seedance2_guard_order_pay_once()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.trans_type = 'order_pay'
     AND NULLIF(BTRIM(NEW.order_no), '') IS NOT NULL THEN
    -- Serialize concurrent grants for the same order. Hash collisions can only
    -- serialize unrelated orders; they cannot cause a grant to be skipped.
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.order_no, 0));

    IF EXISTS (
      SELECT 1
      FROM public.seedance2_credits AS existing
      WHERE existing.trans_type = 'order_pay'
        AND existing.order_no = NEW.order_no
    ) THEN
      -- Silently skip the duplicate so legacy callers remain retry-safe.
      RETURN NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS seedance2_guard_order_pay_once
ON public.seedance2_credits;

CREATE TRIGGER seedance2_guard_order_pay_once
BEFORE INSERT ON public.seedance2_credits
FOR EACH ROW
EXECUTE FUNCTION public.seedance2_guard_order_pay_once();

COMMENT ON FUNCTION public.seedance2_guard_order_pay_once() IS
  'Serializes order_pay inserts by order_no and silently skips duplicate paid-credit grants.';
