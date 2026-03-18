-- ─────────────────────────────────────────────────────────────────
-- 381  EFOS Test Print — Job-kind tagging + scope binding
--
--      Adds job_kind (production|test_print) and scope linkage columns
--      to efos_print_jobs so test prints can be scope-bound and linked
--      to freeze incidents for the unfreeze proof gate.
-- ─────────────────────────────────────────────────────────────────

ALTER TABLE efos_print_jobs ADD COLUMN job_kind TEXT NOT NULL DEFAULT 'production';
ALTER TABLE efos_print_jobs ADD COLUMN scope_type TEXT DEFAULT NULL;
ALTER TABLE efos_print_jobs ADD COLUMN scope_id TEXT DEFAULT NULL;
ALTER TABLE efos_print_jobs ADD COLUMN frozen_incident_id TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_efos_jobs_kind ON efos_print_jobs(job_kind, created_at);
CREATE INDEX IF NOT EXISTS idx_efos_jobs_scope ON efos_print_jobs(scope_type, scope_id, job_kind);
