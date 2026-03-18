-- ─────────────────────────────────────────────────────────────────────────────
-- 208  ChannelSet Approval Governance
--
--      Promotes ChannelSets to the same governance tier as ICC profiles.
--
--      Status lifecycle:
--        create → status='staged'   (not production-eligible)
--        admin approve → status='approved'  (production-eligible)
--        admin archive → status='archived'  (read-only historical)
--
--      Job create gate (POST /efos/print/jobs) will require
--        status='approved' AND approved_at IS NOT NULL
--      — exactly mirroring the profile approval gate.
--
--      SQLite cannot ALTER a CHECK constraint, so we recreate
--      efos_channelsets with the new status set and migrate data.
--      Existing 'active' rows become 'staged' (never formally approved).
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Step 1: Create new efos_channelsets with updated schema ──────────────────

CREATE TABLE IF NOT EXISTS efos_channelsets_new (
  channelset_id    TEXT PRIMARY KEY,
  status           TEXT NOT NULL
                   CHECK (status IN ('staged','approved','archived')),

  name             TEXT NOT NULL,
  printer_family   TEXT NOT NULL,
  ink_set          TEXT NOT NULL,

  channelset_json   TEXT NOT NULL,
  channelset_sha256 TEXT NOT NULL UNIQUE,

  -- Approval governance columns (populated by approval endpoint)
  approved_at               TEXT NULL,
  approved_by               TEXT NULL,
  approval_attestation_id   TEXT NULL,
  approval_note             TEXT NULL,

  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- ── Step 2: Migrate existing data ────────────────────────────────────────────
--   active   → staged   (was never formally approved under new scheme)
--   archived → archived (unchanged)

INSERT INTO efos_channelsets_new (
  channelset_id, status, name, printer_family, ink_set,
  channelset_json, channelset_sha256,
  approved_at, approved_by, approval_attestation_id, approval_note,
  created_at, updated_at
)
SELECT
  channelset_id,
  CASE status
    WHEN 'active'   THEN 'staged'
    WHEN 'archived' THEN 'archived'
    ELSE 'staged'
  END AS status,
  name, printer_family, ink_set,
  channelset_json, channelset_sha256,
  NULL, NULL, NULL, NULL,
  created_at, updated_at
FROM efos_channelsets;

-- ── Step 3: Swap tables ───────────────────────────────────────────────────────

DROP TABLE efos_channelsets;
ALTER TABLE efos_channelsets_new RENAME TO efos_channelsets;

-- ── Step 4: Indexes ───────────────────────────────────────────────────────────

-- Composite: most common query — status + family (used by job create gate)
CREATE INDEX IF NOT EXISTS idx_channelsets_status_family
  ON efos_channelsets(status, printer_family, updated_at DESC);

-- Family index (preserve original pattern)
CREATE INDEX IF NOT EXISTS idx_channelsets_family
  ON efos_channelsets(printer_family, status, updated_at DESC);

-- ── ChannelSet Approvals — immutable audit log ────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_channelset_approvals (
  approval_id              TEXT PRIMARY KEY,   -- "ca_<uuid>"
  channelset_id            TEXT NOT NULL,
  channelset_sha256        TEXT NOT NULL,

  approved_by              TEXT NOT NULL,
  approved_at              TEXT NOT NULL,
  note                     TEXT NULL,

  -- sha256(deepCanonical(approval event json)) — forensic tamper-evidence
  approval_event_hash      TEXT NOT NULL,
  -- links to efos_attestations if attestation service was available
  approval_attestation_id  TEXT NULL
);

CREATE INDEX IF NOT EXISTS idx_channelset_approvals_id_time
  ON efos_channelset_approvals(channelset_id, approved_at DESC);

-- ── ChannelSet Events — ordered event stream ─────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_channelset_events (
  event_id          TEXT PRIMARY KEY,   -- "ce_<uuid>"
  channelset_id     TEXT NOT NULL,
  channelset_sha256 TEXT NOT NULL,
  event_type        TEXT NOT NULL
                    CHECK (event_type IN ('created','approved','archived','updated')),
  event_json        TEXT NOT NULL,
  actor_id          TEXT NULL,
  created_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_channelset_events_id_time
  ON efos_channelset_events(channelset_id, created_at DESC);
