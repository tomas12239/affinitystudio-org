ALTER TABLE public.seedance2_users
  ADD COLUMN IF NOT EXISTS signup_device_hash text;

CREATE INDEX IF NOT EXISTS idx_seedance2_users_signup_device_hash_created_at
  ON public.seedance2_users (signup_device_hash, created_at DESC)
  WHERE signup_device_hash IS NOT NULL;
