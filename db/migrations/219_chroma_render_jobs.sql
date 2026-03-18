-- ─────────────────────────────────────────────────────────────────────────────
-- 219  Chroma Render Job Queue
--
-- Purpose:
--   Queue-backed render execution flow for Chroma Develop:
--   API enqueue -> queued job -> worker claim/run -> render row persisted
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS chroma_render_jobs (
  id TEXT PRIMARY KEY,                 -- rj_<uuid>
  org_id TEXT NOT NULL,

  raw_asset_id TEXT NOT NULL,
  edit_recipe_id TEXT NOT NULL,

  render_kind TEXT NOT NULL CHECK (render_kind IN ('preview', 'proof', 'master_tiff')),
  output_format TEXT NOT NULL CHECK (output_format IN ('jpeg', 'tiff')),

  pipeline_version TEXT NOT NULL,      -- e.g. "chroma-renderer@0.1.0"
  recipe_sha256 TEXT NOT NULL,
  raw_sha256 TEXT NOT NULL,

  idempotency_key TEXT NOT NULL,       -- prevents duplicates

  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  queued_at TEXT NOT NULL,
  started_at TEXT DEFAULT NULL,
  completed_at TEXT DEFAULT NULL,

  failure_code TEXT DEFAULT NULL,
  failure_detail TEXT DEFAULT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_chroma_render_jobs_idem
  ON chroma_render_jobs(org_id, idempotency_key);

CREATE INDEX IF NOT EXISTS idx_chroma_render_jobs_status
  ON chroma_render_jobs(status, queued_at);

CREATE TABLE IF NOT EXISTS chroma_render_job_events (
  id TEXT PRIMARY KEY,                 -- rje_<uuid>
  render_job_id TEXT NOT NULL,
  kind TEXT NOT NULL,                  -- claimed|decoded|applied_recipe|converted|written|completed|failed
  detail_json TEXT DEFAULT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chroma_render_job_events
  ON chroma_render_job_events(render_job_id, created_at);

