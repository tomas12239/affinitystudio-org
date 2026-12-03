-- Track the Seedance2 -> Seed Imagine migration funnel without overwriting
-- first-touch acquisition fields on existing users.
-- Safe to run repeatedly.

CREATE TABLE IF NOT EXISTS public.seedance2_brand_migration_events (
  id BIGSERIAL PRIMARY KEY,
  migration_id UUID NOT NULL,
  user_uuid VARCHAR(255),
  entry_point VARCHAR(16) NOT NULL,
  event_type VARCHAR(16) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT seedance2_brand_migration_event_unique
    UNIQUE (migration_id, event_type),
  CONSTRAINT seedance2_brand_migration_entry_point_check
    CHECK (entry_point IN ('banner', 'modal', 'unknown')),
  CONSTRAINT seedance2_brand_migration_event_type_check
    CHECK (event_type IN ('clicked', 'arrived', 'signed_in'))
);

CREATE INDEX IF NOT EXISTS idx_seedance2_brand_migration_events_user_uuid
  ON public.seedance2_brand_migration_events (user_uuid);

CREATE INDEX IF NOT EXISTS idx_seedance2_brand_migration_events_type_created
  ON public.seedance2_brand_migration_events (event_type, created_at DESC);

ALTER TABLE public.seedance2_brand_migration_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.seedance2_brand_migration_events
  FROM anon, authenticated;

REVOKE ALL ON SEQUENCE public.seedance2_brand_migration_events_id_seq
  FROM anon, authenticated;

COMMENT ON TABLE public.seedance2_brand_migration_events IS
  'Server-written events for the Seedance2 to Seed Imagine migration funnel.';
