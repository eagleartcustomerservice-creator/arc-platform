-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 094: Verify Cache
--
-- Pre-built public verification payload for fast GET /verify/:passport_id.
--
-- Built by etl.arc.passport.verify_cache.build.v1 on:
--   • passport.issued
--   • passport.status.changed (revoke, supersede)
--   • rights snapshot updated
--
-- Cache hit path: verification route reads from here first (~1ms).
-- Cache miss path: compute on-demand + backfill (same logic as builder).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS verify_cache (
  passport_id     TEXT PRIMARY KEY REFERENCES passports(passport_id) ON DELETE CASCADE,

  -- Full public verification payload (JSON)
  payload_json    TEXT NOT NULL,

  -- Stable hash of payload_json — lets callers detect changes without re-parsing
  payload_hash    TEXT NOT NULL,

  -- Build metadata
  built_at        TEXT NOT NULL DEFAULT (datetime('now')),
  built_by_job    TEXT,   -- run_id of the job that built this (nullable for manual builds)

  -- Invalidation: when passport status changes, stale = 1 until rebuilt
  is_stale        INTEGER NOT NULL DEFAULT 0 CHECK (is_stale IN (0,1)),
  stale_reason    TEXT,   -- e.g. 'passport.revoked', 'rights.snapshot.updated'

  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_verify_cache_stale
  ON verify_cache (is_stale)
  WHERE is_stale = 1;
