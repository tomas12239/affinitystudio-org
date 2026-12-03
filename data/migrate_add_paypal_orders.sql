ALTER TABLE public.dreaminai_orders
  ADD COLUMN IF NOT EXISTS payment_provider VARCHAR(20) NOT NULL DEFAULT 'stripe',
  ADD COLUMN IF NOT EXISTS paypal_order_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS paypal_capture_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS paypal_payer_email VARCHAR(255),
  ADD COLUMN IF NOT EXISTS paypal_status VARCHAR(50);

CREATE INDEX IF NOT EXISTS idx_dreaminai_orders_paypal_order_id
  ON public.dreaminai_orders(paypal_order_id);
CREATE INDEX IF NOT EXISTS idx_dreaminai_orders_payment_provider
  ON public.dreaminai_orders(payment_provider);
