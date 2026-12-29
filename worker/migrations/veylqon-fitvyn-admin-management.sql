-- Additive management schema. Apply after veylqon-fitvyn.sql as owner.
BEGIN;
CREATE TABLE IF NOT EXISTS fv_admin_roles(owner TEXT PRIMARY KEY REFERENCES fv_admin_members(owner) ON DELETE CASCADE,role TEXT NOT NULL CHECK(role IN ('operator','reviewer','viewer')),enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS fv_catalogue(id TEXT PRIMARY KEY,title TEXT NOT NULL,description TEXT NOT NULL,sport TEXT NOT NULL,goal TEXT NOT NULL,weeks INTEGER NOT NULL,data TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('draft','published','archived')),created TEXT NOT NULL,updated TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS fv_challenge_publication(event TEXT PRIMARY KEY,status TEXT NOT NULL CHECK(status IN ('draft','published','archived')),updated TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS fv_public_moderation(kind TEXT NOT NULL CHECK(kind IN ('post','comment')),target TEXT NOT NULL,hidden INTEGER NOT NULL CHECK(hidden IN (0,1)),reason TEXT NOT NULL,updated TEXT NOT NULL,PRIMARY KEY(kind,target));
CREATE INDEX IF NOT EXISTS fv_catalogue_status ON fv_catalogue(status,updated);
CREATE INDEX IF NOT EXISTS fv_challenge_publication_status ON fv_challenge_publication(status,updated);
COMMIT;
