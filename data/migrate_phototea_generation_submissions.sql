-- Durable request identity, independent of moderation. No prompts or media stored.
BEGIN;
CREATE TABLE IF NOT EXISTS public.phototea_generation_submissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_uuid text NOT NULL,
 client_request_id text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('image','video')),
 endpoint text NOT NULL,
 payload_hash text NOT NULL,
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','running','finished')),
 response_json jsonb,
 response_status integer,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_uuid,client_request_id)
);
ALTER TABLE public.phototea_generation_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.phototea_generation_submissions FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.phototea_generation_submissions TO service_role;
COMMIT;
