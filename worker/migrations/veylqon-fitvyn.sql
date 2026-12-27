-- Additive Fitvyn product authorization and membership migration. Run as DB owner.
BEGIN;
CREATE TABLE IF NOT EXISTS fv_admin_bootstrap(singleton INTEGER PRIMARY KEY CHECK(singleton=1),owner TEXT NOT NULL,created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fv_admin_members(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,status TEXT NOT NULL CHECK(status IN ('pending','active')),origin TEXT NOT NULL CHECK(origin IN ('sql','invite')),invited_by TEXT,created TEXT NOT NULL,activated TEXT,invite_hash TEXT,invite_expires TEXT,totp_cipher TEXT,last_step INTEGER NOT NULL DEFAULT -1);
CREATE UNIQUE INDEX IF NOT EXISTS fv_single_initial_admin ON fv_admin_members(origin) WHERE origin='sql';
CREATE TABLE IF NOT EXISTS fv_admin_sessions(session_hash TEXT PRIMARY KEY REFERENCES nx2_sessions(token) ON DELETE CASCADE,owner TEXT NOT NULL REFERENCES fv_admin_members(owner) ON DELETE CASCADE,expires TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fv_admin_audit(id TEXT PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,detail TEXT NOT NULL,created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fv_plan(singleton INTEGER PRIMARY KEY CHECK(singleton=1),price_paise INTEGER NOT NULL CHECK(price_paise BETWEEN 0 AND 10000000),period_days INTEGER NOT NULL CHECK(period_days BETWEEN 1 AND 365),enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),updated TEXT NOT NULL);
INSERT INTO fv_plan(singleton,price_paise,period_days,enabled,updated) VALUES(1,1000,30,1,'2026-01-01T00:00:00.000Z') ON CONFLICT(singleton) DO NOTHING;
CREATE TABLE IF NOT EXISTS fv_coupons(code TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('percent','fixed')),value INTEGER NOT NULL CHECK(value>0),expires TEXT NOT NULL,max_uses INTEGER NOT NULL CHECK(max_uses>0),uses INTEGER NOT NULL DEFAULT 0 CHECK(uses>=0),eligibility TEXT NOT NULL CHECK(eligibility IN ('all','first')),enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fv_memberships(owner TEXT PRIMARY KEY REFERENCES nx2_users(id) ON DELETE CASCADE,expires TEXT NOT NULL,updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fv_activations(id TEXT PRIMARY KEY,owner TEXT REFERENCES nx2_users(id) ON DELETE SET NULL,coupon TEXT NOT NULL REFERENCES fv_coupons(code),price_paise INTEGER NOT NULL,discount_paise INTEGER NOT NULL,total_paise INTEGER NOT NULL CHECK(total_paise=0),created TEXT NOT NULL,expires TEXT NOT NULL,UNIQUE(owner,coupon));
CREATE INDEX IF NOT EXISTS fv_memberships_expiry ON fv_memberships(expires);
CREATE INDEX IF NOT EXISTS fv_admin_audit_created ON fv_admin_audit(created);
COMMIT;

-- Apply reviewed runtime privileges separately using worker/fitvyn-access.sql.
