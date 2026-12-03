-- Generated batch image migration. Review against the target credit schema.
-- Execute successfully before deploying application code.

CREATE TABLE IF NOT EXISTS public.dreaminai_image_generation_batches (
  id SERIAL PRIMARY KEY,
  uuid VARCHAR(255) NOT NULL UNIQUE,
  user_uuid VARCHAR(255) NOT NULL,
  prompt TEXT NOT NULL,
  mode VARCHAR(50) NOT NULL DEFAULT '',
  aspect_ratio VARCHAR(50),
  output_count SMALLINT NOT NULL CHECK (output_count BETWEEN 2 AND 10),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.dreaminai_image_generations
  ADD COLUMN IF NOT EXISTS batch_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS batch_index SMALLINT,
  ADD COLUMN IF NOT EXISTS credit_trans_no VARCHAR(255),
  ADD COLUMN IF NOT EXISTS refund_trans_no VARCHAR(255),
  ADD COLUMN IF NOT EXISTS provider_error_code VARCHAR(255),
  ADD COLUMN IF NOT EXISTS provider_error_message TEXT,
  ADD COLUMN IF NOT EXISTS provider_error_stage VARCHAR(255),
  ADD COLUMN IF NOT EXISTS provider_error_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'dreaminai_image_generations_batch_id_fkey'
  ) THEN
    ALTER TABLE public.dreaminai_image_generations
      ADD CONSTRAINT dreaminai_image_generations_batch_id_fkey
      FOREIGN KEY (batch_id)
      REFERENCES public.dreaminai_image_generation_batches(uuid)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_batch_id
  ON public.dreaminai_image_generations(batch_id);
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_credit_trans_no
  ON public.dreaminai_image_generations(credit_trans_no);
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generations_refund_trans_no
  ON public.dreaminai_image_generations(refund_trans_no);
CREATE INDEX IF NOT EXISTS idx_dreaminai_image_generation_batches_user_created
  ON public.dreaminai_image_generation_batches(user_uuid, created_at DESC);

-- Adapt the INSERT column list if the target credits table differs.
CREATE OR REPLACE FUNCTION public.dreaminai_consume_generation_credit(
  p_user_uuid TEXT,
  p_trans_no TEXT,
  p_credits INTEGER,
  p_expired_at TIMESTAMPTZ
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  available INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(p_user_uuid));

  IF EXISTS (
    SELECT 1 FROM public.dreaminai_credits WHERE trans_no = p_trans_no
  ) THEN
    RETURN TRUE;
  END IF;

  SELECT COALESCE(SUM(credits), 0)
    INTO available
  FROM public.dreaminai_credits
  WHERE user_uuid = p_user_uuid
    AND expired_at >= NOW();

  IF available < p_credits THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.dreaminai_credits
    (trans_no, created_at, user_uuid, trans_type, credits, order_no, expired_at)
  VALUES
    (p_trans_no, NOW(), p_user_uuid, 'generate', -p_credits, '', p_expired_at);

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.dreaminai_consume_generation_credit(TEXT, TEXT, INTEGER, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dreaminai_consume_generation_credit(TEXT, TEXT, INTEGER, TIMESTAMPTZ) TO service_role;

COMMENT ON TABLE public.dreaminai_image_generation_batches IS
  'Batch parent records; per-image provider state, errors, and credit ledger ids remain on image_generations.';
