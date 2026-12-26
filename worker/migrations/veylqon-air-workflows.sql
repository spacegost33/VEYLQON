-- Run as owner of existing VEYLQON production database. Additive only.
BEGIN;
CREATE TABLE IF NOT EXISTS aw_workflows(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,data TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0,next_at TEXT,interval_minutes INTEGER NOT NULL DEFAULT 0,created TEXT NOT NULL,updated TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS aw_runs(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,workflow_id TEXT NOT NULL REFERENCES aw_workflows(id) ON DELETE CASCADE,request_id TEXT NOT NULL,snapshot TEXT NOT NULL,status TEXT NOT NULL,cursor INTEGER NOT NULL DEFAULT 0,log TEXT NOT NULL,approval TEXT,created TEXT NOT NULL,updated TEXT NOT NULL,UNIQUE(owner,request_id));
CREATE TABLE IF NOT EXISTS aw_files(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES nx2_users(id) ON DELETE CASCADE,name TEXT NOT NULL,mime TEXT NOT NULL,content TEXT NOT NULL,created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS aw_workflows_due ON aw_workflows(next_at);
CREATE INDEX IF NOT EXISTS aw_runs_owner ON aw_runs(owner,updated);
CREATE INDEX IF NOT EXISTS aw_runs_queue ON aw_runs(status,updated);
CREATE INDEX IF NOT EXISTS aw_files_owner ON aw_files(owner,created);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.aw_workflows,public.aw_runs,public.aw_files TO "veylqon_production_worker";
COMMIT;
