-- Additive Bookvyn schema; run as database owner after review. No checkout activation.
BEGIN;
CREATE TABLE IF NOT EXISTS bv_admins(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS bv_products(id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, data TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bv_coupons(code TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bv_orders(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES nx2_users(id), idem TEXT NOT NULL, status TEXT NOT NULL, data TEXT NOT NULL, created TEXT NOT NULL, UNIQUE(owner,idem));
CREATE TABLE IF NOT EXISTS bv_coins(id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES nx2_users(id), order_id TEXT NOT NULL REFERENCES bv_orders(id), delta INTEGER NOT NULL, reason TEXT NOT NULL, created TEXT NOT NULL, UNIQUE(order_id,reason));
CREATE TABLE IF NOT EXISTS bv_saved(owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE, kind TEXT NOT NULL, product TEXT NOT NULL REFERENCES bv_products(id) ON DELETE CASCADE, variant TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY(owner,kind,product,variant));
CREATE TABLE IF NOT EXISTS bv_waitlist(owner TEXT PRIMARY KEY REFERENCES nx2_users(id), data TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS bv_campaigns(cycle TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS bv_orders_owner ON bv_orders(owner,created);
CREATE INDEX IF NOT EXISTS bv_coins_owner ON bv_coins(owner);
COMMIT;

-- Independently review and replace this placeholder with the existing restricted
-- Hyperdrive login. Use the database owner; never grant runtime write access to bv_admins.
-- GRANT SELECT ON public.bv_admins TO "REPLACE_WITH_HYPERDRIVE_ROLE";
-- GRANT SELECT,INSERT,UPDATE,DELETE ON public.bv_products,public.bv_coupons,
--   public.bv_orders,public.bv_coins,public.bv_saved,public.bv_waitlist,public.bv_campaigns TO "REPLACE_WITH_HYPERDRIVE_ROLE";
-- Explicit owner-managed administrator enrollment: INSERT INTO public.bv_admins(owner) VALUES ('existing-verified-user-id');
