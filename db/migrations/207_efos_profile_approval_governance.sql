-- ─────────────────────────────────────────────────────────────────────────────
-- 207  Profile Approval Governance — Print OS Controlled Configuration
--
--      Profiles become controlled configuration artifacts:
--        ingest → staged  (not production-eligible)
--        admin approve → approved  (production-eligible)
--        admin archive → archived  (read-only, historical)
--
--      New columns on efos_icc_profiles:
--        approval_attestation_id — links the approval decision to an
--          immutable canonical-JSON event (hash-chained, auditable)
--        approval_note — human-readable reason for the approval decision
--
--      New table: efos_profile_approvals
--        Immutable log of every approval decision.
--        Each row stores the canonical event hash + optional attestation ID
--        for forensic verification.
--
--      New event type: 'approved' in efos_profile_events
--        (added to CHECK constraint via drop/recreate since SQLite cannot
--         ALTER CHECK constraints)
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Additional governance columns on efos_icc_profiles ──────────────────────

ALTER TABLE efos_icc_profiles ADD COLUMN approval_attestation_id TEXT;
ALTER TABLE efos_icc_profiles ADD COLUMN approval_note            TEXT;

-- ── Composite index for policy-gate queries ─────────────────────────────────
-- Used by loadProfileMeta / loadProfileBytes to enforce:
--   status IN ('active','staged') AND verified_at IS NOT NULL

CREATE INDEX IF NOT EXISTS idx_profiles_approval_gate
  ON efos_icc_profiles(approval_status, verified_at)
  WHERE approval_status IN ('approved', 'pending');

-- ── Approvals table — immutable audit log ───────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_profile_approvals (
  approval_id              TEXT PRIMARY KEY,       -- pa_<uuid>
  profile_sha256           TEXT NOT NULL,
  approved_by              TEXT NOT NULL,           -- admin person_id
  approved_at              TEXT NOT NULL,           -- ISO timestamp
  note                     TEXT,

  -- Canonical event hash for forensic verification
  approval_event_hash      TEXT NOT NULL,           -- sha256(canonical approval event json)
  approval_attestation_id  TEXT                     -- link to efos_attestations if available
);

CREATE INDEX IF NOT EXISTS idx_profile_approvals_sha_time
  ON efos_profile_approvals(profile_sha256, approved_at DESC);

-- ── Extend efos_profile_events CHECK to include 'approved' ──────────────────
-- SQLite cannot ALTER CHECK constraints, but the original CHECK on
-- efos_profile_events was created in migration 205.
-- We recreate the table with the extended event_type set.

CREATE TABLE IF NOT EXISTS efos_profile_events_new (
  event_id         TEXT PRIMARY KEY,
  profile_sha256   TEXT NOT NULL,
  event_type       TEXT NOT NULL
    CHECK (event_type IN (
      'ingested',
      'verified',
      'approved',
      'archived',
      'label_updated',
      'approval_changed',
      'device_binding_updated'
    )),
  event_json       TEXT NOT NULL,
  actor_id         TEXT,
  created_at       TEXT NOT NULL
);

INSERT INTO efos_profile_events_new
  SELECT * FROM efos_profile_events;

DROP TABLE efos_profile_events;

ALTER TABLE efos_profile_events_new RENAME TO efos_profile_events;

CREATE INDEX IF NOT EXISTS idx_profile_events_sha_time
  ON efos_profile_events(profile_sha256, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_profile_events_type
  ON efos_profile_events(event_type, created_at DESC);
