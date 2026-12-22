-- Run ONCE in the existing VEYLQON database as its owner after reviewing role and table names.
-- Replace the quoted placeholder with the dedicated, non-owner Hyperdrive login.
BEGIN;
CREATE SCHEMA IF NOT EXISTS nova_edge;
CREATE TABLE IF NOT EXISTS nova_edge.limits (
  k text PRIMARY KEY, hits integer NOT NULL, until_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS limits_expiry ON nova_edge.limits(until_at);
DO $permissions$
DECLARE
  target text := 'REPLACE_WITH_HYPERDRIVE_ROLE';
  t record;
BEGIN
  IF target=current_user OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=target AND rolcanlogin AND NOT rolsuper AND NOT rolcreaterole AND NOT rolbypassrls)
     OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname='neon_superuser' AND pg_has_role(target,oid,'MEMBER'))
     OR EXISTS (SELECT 1 FROM pg_database WHERE datname=current_database() AND pg_get_userbyid(datdba)=target)
  THEN RAISE EXCEPTION 'Use an existing restricted login, not an owner or admin'; END IF;
  IF to_regclass('public.nx2_users') IS NULL OR to_regclass('public.nh_social_posts') IS NULL THEN
    RAISE EXCEPTION 'Expected initialized VEYLQON schema';
  END IF;
  EXECUTE format('GRANT USAGE ON SCHEMA public,nova_edge TO %I',target);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON nova_edge.limits TO %I',target);
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename ~ '^(nx2|nh)_' LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO %I',t.tablename,target);
  END LOOP;
END; $permissions$;
COMMIT;
