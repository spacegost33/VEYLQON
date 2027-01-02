-- Run once as the production database owner after the additive migration.
-- Set the exact existing verified VEYLQON account ID. The user must sign in
-- and enroll their own authenticator (no shared seed or password in SQL).
BEGIN;
DO $skilqon$
DECLARE chosen text := 'REPLACE_WITH_VERIFIED_EXISTING_USER_ID';
BEGIN
 IF chosen='REPLACE_WITH_VERIFIED_EXISTING_USER_ID' OR NOT EXISTS (SELECT 1 FROM public.nx2_users WHERE id=chosen AND email_verified=1) THEN
   RAISE EXCEPTION 'Select a verified existing VEYLQON identity';
 END IF;
 IF EXISTS (SELECT 1 FROM public.sq_admin WHERE role='owner') THEN
   RAISE EXCEPTION 'MentorSlate owner is already provisioned';
 END IF;
 INSERT INTO public.sq_admin(owner,role,enabled,created) VALUES(chosen,'owner',1,to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
END; $skilqon$;
COMMIT;
