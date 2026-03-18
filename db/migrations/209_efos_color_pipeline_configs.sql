-- ─────────────────────────────────────────────────────────────────────────────
-- 209  Color Pipeline Configs (CPC) — Operator-Grade Color Pipeline Registry
--
--      A CPC is the operator-facing abstraction that bundles:
--        • ICC transform inputs (profiles + intent + BPC + adaptation)
--        • ChannelSet reference (ink line-up)
--        • Screening preset reference (dither mode + params)
--        • Optional transport profile
--
--      Lifecycle: staged → approved → archived
--
--      The cpc_sha256 is computed from the functional payload only
--      (transform + screening + transport), so renaming or re-describing
--      a CPC does NOT change its hash. Any functional change = new CPC.
--
--      Jobs reference a cpc_id + cpc_sha256. The worker verifies the
--      stored cpc_sha256 matches the snapshot's functional hash on every
--      strip-process call — mismatch → incident + abort.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── CPC registry table ──────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_color_pipeline_configs (
  cpc_id                      TEXT PRIMARY KEY,              -- cpc_<uuid>

  -- Lifecycle (governance-controlled)
  status                      TEXT NOT NULL
    CHECK (status IN ('staged', 'approved', 'archived')),

  -- Human-readable metadata (mutable, not part of cpc_sha256)
  name                        TEXT NOT NULL,
  description                 TEXT,

  -- Canonical functional hash + JSON (immutable once created)
  cpc_sha256                  TEXT NOT NULL,                  -- sha256(canonical functional payload)
  cpc_json                    TEXT NOT NULL,                  -- full canonical JSON of functional payload

  -- Denormalized query fields (from transform block)
  source_profile_sha256       TEXT NOT NULL,
  device_profile_sha256       TEXT NOT NULL,
  device_link_profile_sha256  TEXT,

  channelset_id               TEXT NOT NULL,
  channelset_sha256           TEXT NOT NULL,

  screening_preset_id         TEXT NOT NULL,
  screening_preset_sha256     TEXT NOT NULL,

  intent                      TEXT NOT NULL
    CHECK (intent IN ('perceptual', 'relative_colorimetric', 'absolute_colorimetric', 'saturation')),
  bpc                         INTEGER NOT NULL CHECK (bpc IN (0, 1)),
  adaptation                  TEXT NOT NULL,

  transport_profile_id        TEXT,

  -- Audit + approval metadata
  created_by                  TEXT,
  created_at                  TEXT NOT NULL,
  updated_at                  TEXT NOT NULL,

  approved_at                 TEXT,
  approved_by                 TEXT,
  approval_note               TEXT,
  approval_attestation_id     TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cpc_sha
  ON efos_color_pipeline_configs(cpc_sha256);

CREATE INDEX IF NOT EXISTS idx_cpc_status_updated
  ON efos_color_pipeline_configs(status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_cpc_lookup
  ON efos_color_pipeline_configs(channelset_id, device_profile_sha256, screening_preset_id, status);

-- ── CPC events table (forensic trail) ───────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_cpc_events (
  event_id                    TEXT PRIMARY KEY,              -- ce_<uuid>
  cpc_id                      TEXT NOT NULL,
  cpc_sha256                  TEXT NOT NULL,
  event_type                  TEXT NOT NULL
    CHECK (event_type IN ('created', 'approved', 'archived')),
  event_json                  TEXT NOT NULL,
  actor_id                    TEXT,
  created_at                  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cpc_events_id_time
  ON efos_cpc_events(cpc_id, created_at DESC);

-- ── CPC approvals table (immutable audit log) ──────────────────────────────

CREATE TABLE IF NOT EXISTS efos_cpc_approvals (
  approval_id                 TEXT PRIMARY KEY,              -- cpa_<uuid>
  cpc_id                      TEXT NOT NULL,
  cpc_sha256                  TEXT NOT NULL,
  approved_by                 TEXT NOT NULL,
  approved_at                 TEXT NOT NULL,
  note                        TEXT,

  approval_event_hash         TEXT NOT NULL,
  approval_attestation_id     TEXT
);

CREATE INDEX IF NOT EXISTS idx_cpc_approvals_id_time
  ON efos_cpc_approvals(cpc_id, approved_at DESC);

-- ── Extend efos_print_jobs with CPC binding ─────────────────────────────────

ALTER TABLE efos_print_jobs ADD COLUMN cpc_id     TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN cpc_sha256 TEXT;

CREATE INDEX IF NOT EXISTS idx_efos_pj_cpc
  ON efos_print_jobs(cpc_id)
  WHERE cpc_id IS NOT NULL;
