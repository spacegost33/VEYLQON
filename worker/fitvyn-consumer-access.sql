-- Run as database owner after veylqon-fitvyn-consumer.sql.
BEGIN;
DO $permissions$
DECLARE target text := 'REPLACE_WITH_HYPERDRIVE_ROLE';
BEGIN
 IF target=current_user OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=target AND rolcanlogin AND NOT rolsuper AND NOT rolcreaterole AND NOT rolbypassrls)
 OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname='neon_superuser' AND pg_has_role(target,oid,'MEMBER'))
 OR EXISTS (SELECT 1 FROM pg_database WHERE datname=current_database() AND pg_get_userbyid(datdba)=target)
 THEN RAISE EXCEPTION 'Use an existing restricted login'; END IF;
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.nh_fitvyn_preferences,public.nh_fitvyn_dm_pins,public.nh_fitvyn_training_changes,public.nh_fitvyn_message_keys TO %I',target);
END; $permissions$;
COMMIT;
