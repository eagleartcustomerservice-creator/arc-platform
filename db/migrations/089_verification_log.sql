-- Migration 089: Verification Log
-- Audit log for all calls to public verification endpoints.
-- Stores hashed IP / user-agent for privacy, partner key for API attribution.

CREATE TABLE IF NOT EXISTS verification_logs (
  log_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  passport_id     TEXT,                      -- NULL when passport not found
  action          TEXT NOT NULL CHECK(action IN (
    'verify','rights_now','fingerprint_match','lineage'
  )),
  ip_hash         TEXT,                      -- sha256(IP) hex, never raw IP
  user_agent_hash TEXT,                      -- sha256(UA) hex
  partner_key_id  TEXT,                      -- optional: which partner API key called
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_verify_logs_passport
  ON verification_logs(passport_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_verify_logs_created
  ON verification_logs(created_at DESC);
