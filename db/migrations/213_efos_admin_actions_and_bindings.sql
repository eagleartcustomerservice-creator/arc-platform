-- ─────────────────────────────────────────────────────────────────────────────
-- 213  EFOS Admin Actions + CPC Bindings
--
--      Introduces the signed admin action framework and CPC↔Calibration
--      binding layer.
--
--      Design correction: CPC hash (cpc_sha256) is immutable — it covers
--      transform + screening + channelset + intent/BPC/adaptation.
--      Calibration binding is now a SEPARATE governed object:
--
--        CPC (immutable)  →  cpc_sha256 never changes
--        Binding (mutable) → cpc_id → cal_id/cal_sha256, signed + attested
--
--      Tables:
--        efos_admin_keys          — Ed25519 operator key registry
--        efos_admin_actions       — prepare/commit signed action log
--        efos_cpc_bindings        — current CPC↔Calibration pointer
--        efos_cpc_binding_events  — binding audit trail
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Admin keys registry ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_admin_keys (
  admin_key_id   TEXT PRIMARY KEY,           -- ak_<uuid>
  status         TEXT NOT NULL
    CHECK (status IN ('active', 'revoked')),
  label          TEXT NOT NULL,              -- "Marshall Ops Key A"
  algorithm      TEXT NOT NULL,              -- "ed25519"
  public_key_b64 TEXT NOT NULL,              -- base64-encoded public key
  created_at     TEXT NOT NULL,
  revoked_at     TEXT
);

CREATE INDEX IF NOT EXISTS idx_admin_keys_status
  ON efos_admin_keys(status, created_at DESC);

-- ── Admin action log (immutable record of intent + signature) ──────────────

CREATE TABLE IF NOT EXISTS efos_admin_actions (
  action_id        TEXT PRIMARY KEY,         -- aa_<uuid>
  action_type      TEXT NOT NULL,            -- "link_calibration_to_cpc"
  status           TEXT NOT NULL
    CHECK (status IN ('prepared', 'committed', 'rejected', 'expired')),

  admin_key_id     TEXT NOT NULL,
  nonce            TEXT NOT NULL,            -- one-time nonce
  expires_at       TEXT NOT NULL,

  canonical_json   TEXT NOT NULL,            -- exact bytes signed
  canonical_sha256 TEXT NOT NULL,

  signature_b64    TEXT,                     -- set on commit
  committed_at     TEXT,

  attestation_id   TEXT,                     -- attestation of canonical_json+sig
  error_code       TEXT,
  error_json       TEXT,

  created_at       TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_actions_nonce
  ON efos_admin_actions(admin_key_id, nonce);

CREATE INDEX IF NOT EXISTS idx_admin_actions_status_time
  ON efos_admin_actions(status, created_at DESC);

-- ── CPC bindings (current calibration pointer) ────────────────────────────

CREATE TABLE IF NOT EXISTS efos_cpc_bindings (
  cpc_id             TEXT PRIMARY KEY,

  status             TEXT NOT NULL
    CHECK (status IN ('active', 'cleared')),
  binding_sha256     TEXT NOT NULL,          -- sha256(canonical binding json)
  binding_json       TEXT NOT NULL,          -- canonical binding object

  cal_id             TEXT,
  cal_sha256         TEXT,

  bound_by_action_id TEXT NOT NULL,          -- aa_<uuid>
  bound_at           TEXT NOT NULL,

  updated_at         TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cpc_bindings_cal
  ON efos_cpc_bindings(cal_id, bound_at DESC);

-- ── CPC binding events (audit trail) ──────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_cpc_binding_events (
  event_id        TEXT PRIMARY KEY,          -- cbe_<uuid>
  cpc_id          TEXT NOT NULL,
  binding_sha256  TEXT NOT NULL,
  action_id       TEXT NOT NULL,
  event_type      TEXT NOT NULL
    CHECK (event_type IN ('bound', 'cleared')),
  event_json      TEXT NOT NULL,
  created_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cpc_binding_events_id_time
  ON efos_cpc_binding_events(cpc_id, created_at DESC);
