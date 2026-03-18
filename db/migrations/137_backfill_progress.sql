-- Migration 137: backfill_progress — tracks backfill runner state
--
-- The backfill runner enumerates master assets missing facts or derivatives
-- and enqueues analyze/plan jobs in batches. Progress markers prevent
-- rescanning the entire catalog on restart.
--
-- Each backfill "run" gets a row. The runner writes cursor/progress
-- atomically so it can resume from where it left off.

CREATE TABLE IF NOT EXISTS backfill_progress (
  backfill_id       TEXT PRIMARY KEY,
  backfill_type     TEXT NOT NULL CHECK(backfill_type IN (
    'master_analyze',       -- enumerate masters missing asset_master_facts
    'derivatives_plan'      -- enumerate masters with facts but missing derivatives
  )),

  -- Run state
  status            TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
    'pending', 'running', 'paused', 'completed', 'failed', 'cancelled'
  )),

  -- Cursor: the last master_id processed (lexicographic sort)
  -- Resume from here on restart. NULL = start from beginning.
  cursor_master_id  TEXT,

  -- Progress counters
  total_scanned     INTEGER NOT NULL DEFAULT 0,
  total_enqueued    INTEGER NOT NULL DEFAULT 0,
  total_skipped     INTEGER NOT NULL DEFAULT 0,
  total_errors      INTEGER NOT NULL DEFAULT 0,

  -- Rate limit config (persisted so restarts keep the same settings)
  batch_size        INTEGER NOT NULL DEFAULT 50,
  delay_between_batches_ms INTEGER NOT NULL DEFAULT 2000,
  max_enqueue_per_run INTEGER NOT NULL DEFAULT 5000,

  -- Run metadata
  started_at        TEXT,
  paused_at         TEXT,
  completed_at      TEXT,
  last_batch_at     TEXT,
  error_message     TEXT,

  -- Trigger metadata
  triggered_by      TEXT NOT NULL DEFAULT 'manual',
  correlation_id    TEXT,

  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_bp_type_status ON backfill_progress(backfill_type, status);
CREATE INDEX IF NOT EXISTS idx_bp_status ON backfill_progress(status);
