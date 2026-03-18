PRAGMA foreign_keys = ON;

-- =============================================================================
-- ASSET ACCESS TRACKING: Secure Derivative Handshake Infrastructure
-- =============================================================================
--
-- Sprint P2: Tracks the full lifecycle of asset access tokens used by providers
-- to fetch print-ready derivatives. Creates an audit trail from issuance through
-- download to expiry/revocation, and manages provider-side ephemeral artifacts.
--
-- 2 new tables:
--   asset_access_log          — Token lifecycle tracking (issued → fetched → expired/revoked)
--   provider_ephemeral_artifacts — Provider-side files queued for cleanup
--
-- Security principle: Master files never leave ARC-core. The provider fetches
-- only print-ready derivatives via time-limited, download-counted HMAC tokens.
-- Every fetch is logged for audit and compliance.
--

-- =============================================================================
-- ASSET ACCESS LOG: Token lifecycle + download tracking
-- =============================================================================

CREATE TABLE IF NOT EXISTS asset_access_log (
  access_id TEXT PRIMARY KEY,

  -- Token identity
  token_hash TEXT NOT NULL,           -- SHA-256 of the token (never store raw token)

  -- Scoped access context
  order_id TEXT NOT NULL,
  master_id TEXT NOT NULL,
  partner_id TEXT NOT NULL,
  ticket_id TEXT,                     -- Optional link to job ticket
  scope TEXT NOT NULL DEFAULT 'print_file'
    CHECK(scope IN ('print_file', 'proof_file')),

  -- Download enforcement
  max_downloads INTEGER NOT NULL DEFAULT 3 CHECK(max_downloads > 0),
  download_count INTEGER NOT NULL DEFAULT 0 CHECK(download_count >= 0),

  -- Lifecycle state
  status TEXT NOT NULL DEFAULT 'issued'
    CHECK(status IN ('issued', 'active', 'exhausted', 'expired', 'revoked')),

  -- Timestamps
  issued_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  first_fetched_at TEXT,
  last_fetched_at TEXT,
  revoked_at TEXT,

  -- Metadata
  issued_by TEXT,                     -- Actor who authorized the token
  revoked_by TEXT,                    -- Actor who revoked (if applicable)
  revoke_reason TEXT,

  -- File details (populated on first fetch)
  file_path TEXT,
  file_size_bytes INTEGER,
  content_hash_sha256 TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(order_id) REFERENCES print_orders(order_id),
  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id),
  FOREIGN KEY(ticket_id) REFERENCES provider_job_tickets(ticket_id)
);

CREATE INDEX IF NOT EXISTS idx_access_log_token ON asset_access_log(token_hash);
CREATE INDEX IF NOT EXISTS idx_access_log_order ON asset_access_log(order_id);
CREATE INDEX IF NOT EXISTS idx_access_log_partner ON asset_access_log(partner_id);
CREATE INDEX IF NOT EXISTS idx_access_log_status ON asset_access_log(status);
CREATE INDEX IF NOT EXISTS idx_access_log_master ON asset_access_log(master_id);
CREATE INDEX IF NOT EXISTS idx_access_log_ticket ON asset_access_log(ticket_id);
CREATE INDEX IF NOT EXISTS idx_access_log_issued ON asset_access_log(issued_at);

-- =============================================================================
-- PROVIDER EPHEMERAL ARTIFACTS: Files queued for post-job cleanup
-- =============================================================================
--
-- When a provider fetches a derivative, the file exists temporarily on the
-- provider's infrastructure. After the print job completes (or is cancelled),
-- these artifacts should be cleaned up to maintain the closed security model.
--

CREATE TABLE IF NOT EXISTS provider_ephemeral_artifacts (
  artifact_id TEXT PRIMARY KEY,

  -- Context
  order_id TEXT NOT NULL,
  partner_id TEXT NOT NULL,
  ticket_id TEXT,
  access_id TEXT,                     -- Link back to the access log entry

  -- Artifact details
  artifact_type TEXT NOT NULL DEFAULT 'print_derivative'
    CHECK(artifact_type IN ('print_derivative', 'proof_file', 'job_manifest', 'temp_cache')),
  file_path TEXT,
  object_key TEXT,
  file_size_bytes INTEGER,

  -- Lifecycle
  status TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active', 'cleanup_pending', 'cleaned', 'cleanup_failed', 'retained')),

  -- Cleanup tracking
  cleanup_requested_at TEXT,
  cleanup_completed_at TEXT,
  cleanup_attempts INTEGER NOT NULL DEFAULT 0,
  cleanup_error TEXT,

  -- Retention policy
  retain_until TEXT,                  -- Optional: keep until this date (e.g., for reprints)
  retention_reason TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(order_id) REFERENCES print_orders(order_id),
  FOREIGN KEY(partner_id) REFERENCES print_partners(partner_id),
  FOREIGN KEY(ticket_id) REFERENCES provider_job_tickets(ticket_id),
  FOREIGN KEY(access_id) REFERENCES asset_access_log(access_id)
);

CREATE INDEX IF NOT EXISTS idx_ephemeral_order ON provider_ephemeral_artifacts(order_id);
CREATE INDEX IF NOT EXISTS idx_ephemeral_partner ON provider_ephemeral_artifacts(partner_id);
CREATE INDEX IF NOT EXISTS idx_ephemeral_status ON provider_ephemeral_artifacts(status);
CREATE INDEX IF NOT EXISTS idx_ephemeral_ticket ON provider_ephemeral_artifacts(ticket_id);
CREATE INDEX IF NOT EXISTS idx_ephemeral_access ON provider_ephemeral_artifacts(access_id);
CREATE INDEX IF NOT EXISTS idx_ephemeral_cleanup ON provider_ephemeral_artifacts(status, cleanup_requested_at);
