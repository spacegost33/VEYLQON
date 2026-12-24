-- Run once in the intended VEYLQON database as its owner BEFORE deploying the Shop patch.
-- Replace REPLACE_WITH_HYPERDRIVE_ROLE with the existing restricted Worker login.
-- Additive; no existing data is removed. Existing digital checkout remains operational;
-- legacy physical/dropshipping rows stay private until explicitly activated under new rules.
BEGIN;
ALTER TABLE public.nx2_listings ADD COLUMN IF NOT EXISTS fulfillment TEXT NOT NULL DEFAULT 'legacy';
CREATE TABLE IF NOT EXISTS public.nx2_shop_sellers(
 owner TEXT PRIMARY KEY REFERENCES public.nx2_users(id) ON DELETE CASCADE,
 shop_name TEXT NOT NULL,
 locality TEXT NOT NULL,
 locality_key TEXT NOT NULL,
 postal_code TEXT NOT NULL,
 delivery_pins TEXT NOT NULL,
 public_address TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','suspended')),
 revision INTEGER NOT NULL DEFAULT 1,
 created TEXT NOT NULL,
 updated TEXT NOT NULL,
 reviewed_at TEXT,
 reviewed_by TEXT REFERENCES public.nx2_users(id) ON DELETE SET NULL,
 review_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS nx2_shop_sellers_status ON public.nx2_shop_sellers(status,postal_code,locality_key);
DO $grant$
DECLARE target text := 'REPLACE_WITH_HYPERDRIVE_ROLE';
BEGIN
 IF target=current_user OR target='REPLACE_WITH_HYPERDRIVE_ROLE' OR NOT EXISTS(
  SELECT 1 FROM pg_roles WHERE rolname=target AND rolcanlogin AND NOT rolsuper AND NOT rolcreaterole AND NOT rolbypassrls
 ) OR EXISTS (SELECT 1 FROM pg_roles WHERE rolname='neon_superuser' AND pg_has_role(target,oid,'MEMBER'))
    OR EXISTS (SELECT 1 FROM pg_database WHERE datname=current_database() AND pg_get_userbyid(datdba)=target) THEN
  RAISE EXCEPTION 'Set the existing restricted Worker login, not an owner/admin';
 END IF;
 EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.nx2_shop_sellers TO %I',target);
END; $grant$;
COMMIT;
