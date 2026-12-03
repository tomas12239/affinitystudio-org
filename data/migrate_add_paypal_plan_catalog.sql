-- Fixed PayPal subscription catalog. Checkout is read-only.
CREATE TABLE IF NOT EXISTS public."dreaminai_paypal_plan_catalog" (
  id BIGSERIAL PRIMARY KEY,
  paypal_mode VARCHAR(16) NOT NULL CHECK (paypal_mode IN ('sandbox', 'live')),
  plan_key VARCHAR(160) NOT NULL,
  catalog_version INTEGER NOT NULL DEFAULT 1 CHECK (catalog_version > 0),
  business_product_id VARCHAR(120) NOT NULL,
  price_tier INTEGER,
  amount INTEGER NOT NULL CHECK (amount > 0),
  credits INTEGER NOT NULL CHECK (credits > 0),
  currency VARCHAR(16) NOT NULL,
  billing_interval VARCHAR(16) NOT NULL CHECK (billing_interval IN ('WEEK', 'MONTH', 'YEAR')),
  interval_count INTEGER NOT NULL DEFAULT 1 CHECK (interval_count > 0),
  paypal_product_id VARCHAR(255) NOT NULL,
  paypal_plan_id VARCHAR(255) NOT NULL,
  paypal_plan_status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (paypal_mode, plan_key),
  UNIQUE (paypal_mode, paypal_plan_id)
);

CREATE INDEX IF NOT EXISTS "idx_dreaminai_paypal_plan_catalog_checkout"
ON public."dreaminai_paypal_plan_catalog"(paypal_mode, business_product_id, price_tier, enabled);

ALTER TABLE public."dreaminai_paypal_plan_catalog" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public."dreaminai_paypal_plan_catalog" FROM PUBLIC;
REVOKE ALL ON public."dreaminai_paypal_plan_catalog" FROM anon, authenticated;
GRANT ALL ON public."dreaminai_paypal_plan_catalog" TO service_role;

REVOKE ALL ON SEQUENCE public."dreaminai_paypal_plan_catalog_id_seq" FROM PUBLIC;
REVOKE ALL ON SEQUENCE public."dreaminai_paypal_plan_catalog_id_seq" FROM anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public."dreaminai_paypal_plan_catalog_id_seq" TO service_role;

COMMENT ON TABLE public."dreaminai_paypal_plan_catalog" IS
'Server-only registry of pre-provisioned, fixed-price PayPal subscription Plans.';
