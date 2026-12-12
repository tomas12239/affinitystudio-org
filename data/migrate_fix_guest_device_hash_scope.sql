BEGIN;

-- 1) Ensure PRIMARY KEY (user_uuid) on affinitystudio_trial_claims and drop any unscoped device/browser unique indexes
DO $$
DECLARE
  pk_cols text;
  r record;
BEGIN
  SELECT string_agg(a.attname, ',' ORDER BY u.ord) INTO pk_cols
  FROM pg_constraint c
  JOIN unnest(c.conkey) WITH ORDINALITY AS u(attnum, ord) ON true
  JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum
  WHERE c.conrelid = 'public.affinitystudio_trial_claims'::regclass AND c.contype = 'p';

  IF pk_cols IS DISTINCT FROM 'user_uuid' THEN
    FOR r IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = 'public.affinitystudio_trial_claims'::regclass AND contype = 'p'
    LOOP
      EXECUTE format('ALTER TABLE public.affinitystudio_trial_claims DROP CONSTRAINT %I', r.conname);
    END LOOP;
    ALTER TABLE public.affinitystudio_trial_claims ADD CONSTRAINT affinitystudio_trial_claims_pkey PRIMARY KEY (user_uuid);
  END IF;

  FOR r IN
    SELECT conname, pg_get_constraintdef(oid) AS def
    FROM pg_constraint
    WHERE conrelid = 'public.affinitystudio_trial_claims'::regclass AND contype = 'u'
  LOOP
    IF ((r.def ~ '(device_key|device_hash|hardware_key)' AND r.def !~ '(network_key|ip_hash)')
        OR (r.def ~ '(browser_key|browser_hash)' AND r.def !~ '(user_uuid|user_id)')
        OR r.def ~ 'UNIQUE \(user_uuid\)') THEN
      EXECUTE format('ALTER TABLE public.affinitystudio_trial_claims DROP CONSTRAINT %I', r.conname);
    END IF;
  END LOOP;

  FOR r IN
    SELECT i.indexname, i.indexdef
    FROM pg_indexes i
    WHERE i.schemaname = 'public'
      AND i.tablename = 'affinitystudio_trial_claims'
      AND i.indexdef ILIKE 'CREATE UNIQUE INDEX%'
      AND NOT EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.conrelid = 'public.affinitystudio_trial_claims'::regclass AND c.conname = i.indexname
      )
  LOOP
    IF ((r.indexdef ~ '(device_key|device_hash|hardware_key)' AND r.indexdef !~ '(network_key|ip_hash)')
        OR (r.indexdef ~ '(browser_key|browser_hash)' AND r.indexdef !~ '(user_uuid|user_id)')) THEN
      EXECUTE format('DROP INDEX IF EXISTS public.%I', r.indexname);
    END IF;
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS affinitystudio_trial_claims_device_network_created_idx
  ON public.affinitystudio_trial_claims (device_key, network_key, created_at DESC);

CREATE INDEX IF NOT EXISTS affinitystudio_trial_claims_browser_created_idx
  ON public.affinitystudio_trial_claims (browser_key, created_at DESC)
  WHERE browser_key IS NOT NULL;

ALTER TABLE public.affinitystudio_guest_sessions
  ADD COLUMN IF NOT EXISTS legacy_device_key text;

-- 2) Purge global 'device' tombstones FIRST, drop inherited CHECK constraint
--    (e.g., snapseedapp_identity_tombstones_signal_type_check), enforce ('device_ip', 'browser') and 30d rolling TTL.
ALTER TABLE public.affinitystudio_identity_tombstones
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.affinitystudio_identity_tombstones
  ALTER COLUMN expires_at SET DEFAULT (now() + interval '30 days');

DELETE FROM public.affinitystudio_identity_tombstones WHERE signal_type = 'device';

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname, pg_get_constraintdef(oid) AS def
    FROM pg_constraint
    WHERE conrelid = 'public.affinitystudio_identity_tombstones'::regclass AND contype = 'c'
  LOOP
    IF r.def ~ '(signal_type|kind)' THEN
      EXECUTE format('ALTER TABLE public.affinitystudio_identity_tombstones DROP CONSTRAINT %I', r.conname);
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.affinitystudio_identity_tombstones
  ADD CONSTRAINT affinitystudio_identity_tombstones_signal_type_check
  CHECK (signal_type IN ('device_ip', 'browser'));

UPDATE public.affinitystudio_identity_tombstones
  SET claimed_at = now(),
      expires_at = LEAST(expires_at, now() + interval '30 days')
  WHERE expires_at > claimed_at + interval '30 days'
     OR expires_at > now() + interval '30 days';

-- 3) Drop older overloaded signatures before recreating upgraded RPCs
DROP FUNCTION IF EXISTS public.affinitystudio_guest_open(text, text, text, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.affinitystudio_guest_start(text, text, text, text, text, text, text, text, boolean, integer);

CREATE OR REPLACE FUNCTION public.affinitystudio_guest_open(
  p_token text,
  p_user text,
  p_device text,
  p_browser text,
  p_network text,
  p_country text,
  p_ip text,
  p_signup_device text,
  p_legacy_device text DEFAULT NULL
)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('affinitystudio-guest-open:' || p_network, 0));
  IF (SELECT count(*) FROM public.affinitystudio_guest_sessions WHERE network_key = p_network AND created_at > now() - interval '1 hour') >= 30 THEN
    RETURN false;
  END IF;
  INSERT INTO public.affinitystudio_users(uuid, email, nickname, signin_type, created_at, country_code, signin_ip, signup_device_hash, site_key, signup_domain)
  VALUES(p_user, 'g_' || replace(p_user, '-', '') || '@guest.affinitystudio.org', 'Guest', 'guest', now(), p_country, p_ip, p_signup_device, 'affinitystudio', 'www.affinitystudio.org');
  INSERT INTO public.affinitystudio_guest_sessions(token_hash, user_uuid, device_key, browser_key, network_key, legacy_device_key)
  VALUES(p_token, p_user, p_device, p_browser, p_network, nullif(p_legacy_device, ''));
  RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.affinitystudio_guest_claim(p_token text, p_credits integer)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  s public.affinitystudio_guest_sessions%ROWTYPE;
  u public.affinitystudio_users%ROWTYPE;
  scoped_device_sig text;
BEGIN
  IF p_credits IS NULL OR p_credits NOT IN (30, 150) THEN
    RAISE EXCEPTION 'invalid_trial_amount';
  END IF;

  SELECT * INTO s FROM public.affinitystudio_guest_sessions WHERE token_hash = p_token AND expires_at > now();
  IF NOT FOUND THEN RETURN false; END IF;

  IF s.browser_key IS NOT NULL AND s.browser_key <> '' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('affinitystudio-trial:brw:' || s.browser_key, 0));
  END IF;
  IF s.network_key IS NOT NULL AND s.network_key <> '' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('affinitystudio-trial:net:' || s.network_key, 0));
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('affinitystudio-trial:user:' || s.user_uuid, 0));

  SELECT * INTO s FROM public.affinitystudio_guest_sessions WHERE token_hash = p_token AND expires_at > now() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;

  SELECT * INTO u FROM public.affinitystudio_users WHERE uuid = s.user_uuid AND signin_type = 'guest';
  IF NOT FOUND THEN RETURN false; END IF;

  scoped_device_sig := s.network_key || ':' || s.device_key;

  IF EXISTS(SELECT 1 FROM public.affinitystudio_credits WHERE user_uuid = s.user_uuid AND trans_type = 'new_user')
     OR EXISTS(SELECT 1 FROM public.affinitystudio_trial_claims WHERE user_uuid = s.user_uuid)
  THEN
    RETURN false;
  END IF;

  -- Same device on SAME IP within 30 days (0% cross-IP collisions)
  IF EXISTS(
       SELECT 1 FROM public.affinitystudio_trial_claims c
       WHERE c.network_key = s.network_key
         AND c.created_at > now() - interval '30 days'
         AND (
           c.device_key = s.device_key
           OR (s.legacy_device_key IS NOT NULL AND s.legacy_device_key <> '' AND c.device_key = s.legacy_device_key)
         )
     )
     OR EXISTS(
       SELECT 1 FROM public.affinitystudio_identity_tombstones t
       WHERE t.expires_at > now()
         AND t.signal_type = 'device_ip'
         AND (
           t.signal_key = scoped_device_sig
           OR (s.legacy_device_key IS NOT NULL AND s.legacy_device_key <> '' AND t.signal_key = s.legacy_device_key)
         )
     )
  THEN
    RETURN false;
  END IF;

  -- Same browser within 30-day rolling cooldown
  IF s.browser_key IS NOT NULL AND s.browser_key <> '' AND (
       EXISTS(SELECT 1 FROM public.affinitystudio_trial_claims c WHERE c.browser_key = s.browser_key AND c.created_at > now() - interval '30 days')
       OR EXISTS(SELECT 1 FROM public.affinitystudio_identity_tombstones t WHERE t.expires_at > now() AND t.signal_type = 'browser' AND t.signal_key = s.browser_key)
     )
  THEN
    RETURN false;
  END IF;

  -- NAT slots: 3/24h + 10/30d (paid users excluded)
  IF (SELECT count(*) FROM public.affinitystudio_trial_claims c
      WHERE c.network_key = s.network_key AND c.created_at > now() - interval '24 hours'
        AND c.user_uuid <> s.user_uuid
        AND NOT EXISTS(SELECT 1 FROM public.affinitystudio_orders o WHERE o.user_uuid = c.user_uuid AND o.status = 'paid')) >= 3
     OR (SELECT count(*) FROM public.affinitystudio_trial_claims c
         WHERE c.network_key = s.network_key AND c.created_at > now() - interval '30 days'
           AND c.user_uuid <> s.user_uuid
           AND NOT EXISTS(SELECT 1 FROM public.affinitystudio_orders o WHERE o.user_uuid = c.user_uuid AND o.status = 'paid')) >= 10
  THEN
    RETURN false;
  END IF;

  INSERT INTO public.affinitystudio_trial_claims(user_uuid, device_key, browser_key, network_key)
    VALUES (s.user_uuid, s.device_key, s.browser_key, s.network_key)
    ON CONFLICT (user_uuid) DO NOTHING;

  INSERT INTO public.affinitystudio_credits(trans_no, user_uuid, trans_type, credits, created_at, expired_at)
    VALUES ('guest-trial:' || s.user_uuid, s.user_uuid, 'new_user', p_credits, now(), now() + interval '1 year')
    ON CONFLICT (trans_no) DO NOTHING;

  INSERT INTO public.affinitystudio_identity_tombstones(signal_type, signal_key, claimed_at, expires_at)
    VALUES ('device_ip', scoped_device_sig, now(), now() + interval '30 days')
    ON CONFLICT (signal_type, signal_key) DO UPDATE
      SET claimed_at = now(),
          expires_at = LEAST(greatest(public.affinitystudio_identity_tombstones.expires_at, now() + interval '30 days'), now() + interval '30 days');

  IF s.legacy_device_key IS NOT NULL AND s.legacy_device_key <> '' THEN
    INSERT INTO public.affinitystudio_identity_tombstones(signal_type, signal_key, claimed_at, expires_at)
      VALUES ('device_ip', s.legacy_device_key, now(), now() + interval '30 days')
      ON CONFLICT (signal_type, signal_key) DO UPDATE
        SET claimed_at = now(),
            expires_at = LEAST(greatest(public.affinitystudio_identity_tombstones.expires_at, now() + interval '30 days'), now() + interval '30 days');
  END IF;

  IF s.browser_key IS NOT NULL AND s.browser_key <> '' THEN
    INSERT INTO public.affinitystudio_identity_tombstones(signal_type, signal_key, claimed_at, expires_at)
      VALUES ('browser', s.browser_key, now(), now() + interval '30 days')
      ON CONFLICT (signal_type, signal_key) DO UPDATE
        SET claimed_at = now(),
            expires_at = LEAST(greatest(public.affinitystudio_identity_tombstones.expires_at, now() + interval '30 days'), now() + interval '30 days');
  END IF;

  RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.affinitystudio_guest_start(
  p_token text,
  p_user text,
  p_device text,
  p_browser text,
  p_network text,
  p_country text,
  p_ip text,
  p_signup_device text,
  p_claim boolean,
  p_credits integer,
  p_legacy_device text DEFAULT NULL
)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.affinitystudio_guest_open(p_token, p_user, p_device, p_browser, p_network, p_country, p_ip, p_signup_device, p_legacy_device) THEN
    RETURN false;
  END IF;
  IF p_claim THEN
    PERFORM public.affinitystudio_guest_claim(p_token, p_credits);
  END IF;
  RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.affinitystudio_guest_note_registered(p_user text, p_device text, p_browser text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF p_user IS NULL OR p_user = '' THEN RETURN; END IF;
  IF p_browser IS NOT NULL AND p_browser <> '' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('affinitystudio-trial:brw:' || p_browser, 0));
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('affinitystudio-trial:user:' || p_user, 0));

  IF EXISTS(SELECT 1 FROM public.affinitystudio_credits WHERE user_uuid = p_user AND trans_type = 'new_user')
     OR EXISTS(SELECT 1 FROM public.affinitystudio_orders WHERE user_uuid = p_user AND status = 'paid') THEN
    IF p_device IS NOT NULL AND p_device <> '' THEN
      INSERT INTO public.affinitystudio_identity_tombstones(signal_type, signal_key, claimed_at, expires_at)
        VALUES ('device_ip', p_device, now(), now() + interval '30 days')
        ON CONFLICT (signal_type, signal_key) DO UPDATE
          SET claimed_at = now(),
              expires_at = LEAST(greatest(public.affinitystudio_identity_tombstones.expires_at, now() + interval '30 days'), now() + interval '30 days');
    END IF;
    IF p_browser IS NOT NULL AND p_browser <> '' THEN
      INSERT INTO public.affinitystudio_identity_tombstones(signal_type, signal_key, claimed_at, expires_at)
        VALUES ('browser', p_browser, now(), now() + interval '30 days')
        ON CONFLICT (signal_type, signal_key) DO UPDATE
          SET claimed_at = now(),
              expires_at = LEAST(greatest(public.affinitystudio_identity_tombstones.expires_at, now() + interval '30 days'), now() + interval '30 days');
    END IF;
  END IF;
END $function$;

-- 4) Direct Google signup RPC sharing exact same 3/24h + 10/30d NAT slots
CREATE OR REPLACE FUNCTION public.affinitystudio_claim_registered_trial(
  p_user text,
  p_network text DEFAULT NULL,
  p_credits integer DEFAULT 30
)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF p_user IS NULL OR p_user = '' OR p_credits IS NULL OR p_credits <= 0 THEN
    RETURN false;
  END IF;

  IF p_network IS NOT NULL AND p_network <> '' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('affinitystudio-trial:net:' || p_network, 0));
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('affinitystudio-trial:user:' || p_user, 0));

  IF EXISTS(SELECT 1 FROM public.affinitystudio_credits WHERE user_uuid = p_user AND trans_type = 'new_user')
     OR EXISTS(SELECT 1 FROM public.affinitystudio_trial_claims WHERE user_uuid = p_user)
  THEN
    RETURN false;
  END IF;

  IF p_network IS NOT NULL AND p_network <> '' THEN
    IF (SELECT count(*) FROM public.affinitystudio_trial_claims c
        WHERE c.network_key = p_network AND c.created_at > now() - interval '24 hours'
          AND c.user_uuid <> p_user
          AND NOT EXISTS(SELECT 1 FROM public.affinitystudio_orders o WHERE o.user_uuid = c.user_uuid AND o.status = 'paid')) >= 3
       OR (SELECT count(*) FROM public.affinitystudio_trial_claims c
           WHERE c.network_key = p_network AND c.created_at > now() - interval '30 days'
             AND c.user_uuid <> p_user
             AND NOT EXISTS(SELECT 1 FROM public.affinitystudio_orders o WHERE o.user_uuid = c.user_uuid AND o.status = 'paid')) >= 10
    THEN
      RETURN false;
    END IF;

    INSERT INTO public.affinitystudio_trial_claims(user_uuid, device_key, browser_key, network_key)
      VALUES (p_user, 'oauth:' || p_user, NULL, p_network)
      ON CONFLICT (user_uuid) DO NOTHING;
  END IF;

  INSERT INTO public.affinitystudio_credits(trans_no, user_uuid, trans_type, credits, created_at, expired_at)
    VALUES ('affinitystudio-trial:' || p_user, p_user, 'new_user', p_credits, now(), now() + interval '1 year')
    ON CONFLICT (trans_no) DO NOTHING;

  RETURN true;
END $function$;

-- 5) Lock down ALL guest/trial/video-trial RPCs strictly to service_role (remediates CRITICAL anon=True, auth=True)
REVOKE ALL ON FUNCTION public.affinitystudio_guest_open(text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affinitystudio_guest_open(text, text, text, text, text, text, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.affinitystudio_guest_claim(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affinitystudio_guest_claim(text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.affinitystudio_guest_start(text, text, text, text, text, text, text, text, boolean, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affinitystudio_guest_start(text, text, text, text, text, text, text, text, boolean, integer, text) TO service_role;

REVOKE ALL ON FUNCTION public.affinitystudio_guest_note_registered(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affinitystudio_guest_note_registered(text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.affinitystudio_claim_registered_trial(text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affinitystudio_claim_registered_trial(text, text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.affinitystudio_guest_register(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affinitystudio_guest_register(text, jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.affinitystudio_guest_recover(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affinitystudio_guest_recover(text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.affinitystudio_guest_email_key(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affinitystudio_guest_email_key(text) TO service_role;

REVOKE ALL ON FUNCTION public.affinitystudio_guest_paid_lots(text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affinitystudio_guest_paid_lots(text, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.affinitystudio_guest_signup_claimed(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affinitystudio_guest_signup_claimed(text) TO service_role;

REVOKE ALL ON FUNCTION public.affinitystudio_reserve_video_trial(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affinitystudio_reserve_video_trial(text, text, integer, integer) TO service_role;

COMMIT;
