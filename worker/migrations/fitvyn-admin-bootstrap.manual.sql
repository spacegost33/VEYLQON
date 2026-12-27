-- MANUAL OWNER-ONLY ONE-TIME operation; NOT a runtime migration.
-- Generate a one-time random enrollment token and hash offline as documented.
-- Replace both placeholders in a private SQL editor. Never paste token itself,
-- password, authenticator seed or encryption key into SQL or Git.
BEGIN;
LOCK TABLE public.fv_admin_bootstrap IN EXCLUSIVE MODE;
LOCK TABLE public.fv_admin_members IN SHARE ROW EXCLUSIVE MODE;
DO $fitvyn$
DECLARE
  owner_id text := 'REPLACE_WITH_VERIFIED_EXISTING_USER_ID';
  token_hash text := 'REPLACE_WITH_64_HEX_TOKEN_SHA256';
  ts text := to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  expiry text := to_char((clock_timestamp()+interval '24 hours') AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
BEGIN
  IF token_hash !~ '^[a-f0-9]{64}$' OR owner_id LIKE 'REPLACE_WITH_%' THEN
    RAISE EXCEPTION 'Replace the owner and token hash placeholders';
  END IF;
  IF EXISTS(SELECT 1 FROM public.fv_admin_bootstrap) OR EXISTS(SELECT 1 FROM public.fv_admin_members) THEN
    RAISE EXCEPTION 'Initial Fitvyn admin has already been provisioned';
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.nx2_users WHERE id=owner_id AND email_verified=1) THEN
    RAISE EXCEPTION 'Use an existing, email-verified VEYLQON account';
  END IF;
  INSERT INTO public.fv_admin_bootstrap(singleton,owner,created) VALUES(1,owner_id,ts);
  INSERT INTO public.fv_admin_members(owner,status,origin,created,invite_hash,invite_expires)
    VALUES(owner_id,'pending','sql',ts,token_hash,expiry);
  INSERT INTO public.fv_admin_audit(id,actor,action,detail,created)
    VALUES('initial-fitvyn-admin',owner_id,'initial_admin_provisioned','{}',ts);
END;
$fitvyn$;
COMMIT;
