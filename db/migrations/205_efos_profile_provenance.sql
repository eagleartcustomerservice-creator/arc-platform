-- -----------------------------------------------------------------
-- 205  ICC Profile Provenance — Audit-Grade Profile Verification
--
-- Adds:
--   1. verified_at on efos_icc_profiles — marks when ICC header
--      sanity checks pass (acsp signature, declared size, etc.)
--   2. efos_profile_events — forensic trail of all profile lifecycle
--      events (ingested, verified, archived, label_updated, etc.)
--
-- Together with the existing sha256 + file_size_bytes + icc_store,
-- this gives audit-grade provenance: you can prove exactly which
-- ICC bytes were used for any print job.
-- -----------------------------------------------------------------

-- ── Verified timestamp on profiles ────────────────────────────────

ALTER TABLE efos_icc_profiles ADD COLUMN verified_at TEXT;

-- ── Profile Events (forensic trail) ──────────────────────────────

CREATE TABLE IF NOT EXISTS efos_profile_events (
  event_id         TEXT PRIMARY KEY,
  profile_sha256   TEXT NOT NULL,
  event_type       TEXT NOT NULL
    CHECK (event_type IN (
      'ingested',
      'verified',
      'archived',
      'label_updated',
      'approval_changed',
      'device_binding_updated'
    )),
  event_json       TEXT NOT NULL,
  actor_id         TEXT,
  created_at       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_profile_events_sha_time
  ON efos_profile_events(profile_sha256, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_profile_events_type
  ON efos_profile_events(event_type, created_at DESC);
