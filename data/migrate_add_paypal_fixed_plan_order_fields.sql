ALTER TABLE public.seedance2_orders
  ADD COLUMN IF NOT EXISTS paypal_plan_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS paypal_plan_key VARCHAR(160),
  ADD COLUMN IF NOT EXISTS paypal_catalog_version INTEGER;

CREATE INDEX IF NOT EXISTS idx_seedance2_orders_paypal_plan_id
  ON public.seedance2_orders(paypal_plan_id);
