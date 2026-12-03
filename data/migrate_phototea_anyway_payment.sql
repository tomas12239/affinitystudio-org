-- Review against the real schema before execution. Additive and idempotent.
ALTER TABLE "public"."phototea_orders"
  ADD COLUMN IF NOT EXISTS checkout_attempt_id varchar(80),
  ADD COLUMN IF NOT EXISTS anyway_order_id varchar(255),
  ADD COLUMN IF NOT EXISTS anyway_payment_link_id varchar(255),
  ADD COLUMN IF NOT EXISTS anyway_product_id varchar(255),
  ADD COLUMN IF NOT EXISTS anyway_status varchar(32),
  ADD COLUMN IF NOT EXISTS anyway_last_event_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS uq_anyway_order_id_phototea_orders
  ON "public"."phototea_orders"(anyway_order_id) WHERE anyway_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_checkout_attempt_user_phototea_orders
  ON "public"."phototea_orders"(user_uuid, checkout_attempt_id)
  WHERE checkout_attempt_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_anyway_product_phototea_orders
  ON "public"."phototea_orders"(anyway_product_id, created_at DESC)
  WHERE payment_provider = 'anyway';

CREATE INDEX IF NOT EXISTS idx_anyway_subscription_phototea_orders
  ON "public"."phototea_orders"(sub_id, created_at DESC)
  WHERE payment_provider = 'anyway' AND sub_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_provider_transaction_phototea_orders
  ON "public"."phototea_orders"(payment_provider, provider_transaction_id)
  WHERE provider_transaction_id IS NOT NULL;

-- Run a duplicate query before creating this rollout-scoped credit guard.
CREATE UNIQUE INDEX IF NOT EXISTS uq_positive_order_payment_after_anyway_phototea_credits
  ON "public"."phototea_credits"(order_no)
  WHERE trans_type = 'order_pay'
    AND credits > 0
    AND created_at >= '2026-09-29T00:00:00Z'::timestamptz;
