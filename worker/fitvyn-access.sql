-- Run as the database owner after veylqon-fitvyn.sql.
-- Replace the target with the existing restricted Hyperdrive runtime login.
BEGIN;
DO $permissions$
DECLARE
  target text := 'REPLACE_WITH_HYPERDRIVE_ROLE';
BEGIN
  IF target=current_user OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=target AND rolcanlogin AND NOT rolsuper AND NOT rolcreaterole AND NOT rolbypassrls)
     OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname='neon_superuser' AND pg_has_role(target,oid,'MEMBER'))
     OR EXISTS (SELECT 1 FROM pg_database WHERE datname=current_database() AND pg_get_userbyid(datdba)=target)
  THEN RAISE EXCEPTION 'Use an existing restricted login, not an owner or administrator'; END IF;
  IF to_regclass('public.fv_admin_members') IS NULL OR to_regclass('public.fv_activations') IS NULL
  THEN RAISE EXCEPTION 'Run the Fitvyn migration first'; END IF;
  EXECUTE format('GRANT USAGE ON SCHEMA public TO %I',target);
  -- No runtime INSERT/UPDATE/DELETE privilege on bootstrap marker.
  EXECUTE format('GRANT SELECT ON public.fv_admin_bootstrap TO %I',target);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public.fv_admin_members TO %I',target);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.fv_admin_sessions TO %I',target);
  -- Append-only audit and activation ledger. No runtime history rewriting.
  EXECUTE format('GRANT SELECT,INSERT ON public.fv_admin_audit,public.fv_activations TO %I',target);
  EXECUTE format('GRANT SELECT,UPDATE ON public.fv_plan TO %I',target);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public.fv_coupons,public.fv_memberships TO %I',target);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public.fv_admin_roles,public.fv_catalogue,public.fv_challenge_publication,public.fv_public_moderation TO %I',target);
  IF has_table_privilege(target,'public.fv_admin_bootstrap','INSERT,UPDATE,DELETE,TRUNCATE')
    OR has_table_privilege(target,'public.fv_admin_audit','UPDATE,DELETE,TRUNCATE')
    OR has_table_privilege(target,'public.fv_activations','UPDATE,DELETE,TRUNCATE')
  THEN RAISE EXCEPTION 'Unexpected inherited write access on Fitvyn protected tables'; END IF;
END; $permissions$;
COMMIT;
