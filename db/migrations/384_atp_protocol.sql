-- ARC Trust Protocol (ATP) — verification infrastructure for the visual internet.
-- 3 tables: platforms (linked to partner_keys), verification log, trust scores.

-- ── ATP Platforms ──────────────────────────────────────────────────────────
-- Each platform (Adobe, OpenAI, Getty, etc.) is linked to a partner_key.
CREATE TABLE IF NOT EXISTS atp_platforms (
  platform_id        TEXT PRIMARY KEY,
  partner_key_id     TEXT NOT NULL REFERENCES partner_keys(key_id),
  display_name       TEXT NOT NULL,
  platform_type      TEXT NOT NULL CHECK (platform_type IN (
    'ai_training','marketplace','social_media','museum',
    'search_engine','publisher')),
  trust_scope_json   TEXT NOT NULL DEFAULT '["fingerprint_match","rights_check"]',
  verification_level TEXT NOT NULL DEFAULT 'basic'
    CHECK (verification_level IN ('basic','standard','enterprise')),
  public_key_pem     TEXT,
  webhook_url        TEXT,
  monthly_quota      INTEGER NOT NULL DEFAULT 10000,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_atp_platforms_partner_key
  ON atp_platforms(partner_key_id);
CREATE INDEX IF NOT EXISTS idx_atp_platforms_type
  ON atp_platforms(platform_type);

-- ── ATP Verification Log ──────────────────────────────────────────────────
-- Every verification query is audited for compliance and analytics.
CREATE TABLE IF NOT EXISTS atp_verification_log (
  verification_id    TEXT PRIMARY KEY,
  platform_id        TEXT NOT NULL,
  request_type       TEXT NOT NULL CHECK (request_type IN (
    'fingerprint_match','rights_check','ownership_verify','full_verify')),
  query_hash         TEXT NOT NULL,
  artwork_id         TEXT,
  match_confidence   REAL,
  license_status     TEXT,
  response_signature TEXT,
  latency_ms         INTEGER NOT NULL,
  cache_hit          INTEGER NOT NULL DEFAULT 0,
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_atp_vlog_platform_date
  ON atp_verification_log(platform_id, created_at);
CREATE INDEX IF NOT EXISTS idx_atp_vlog_query_hash
  ON atp_verification_log(query_hash);
CREATE INDEX IF NOT EXISTS idx_atp_vlog_artwork
  ON atp_verification_log(artwork_id);

-- ── ATP Trust Scores ──────────────────────────────────────────────────────
-- Materialized per-artwork trust score (0–100), recomputed on demand.
CREATE TABLE IF NOT EXISTS atp_trust_scores (
  master_id           TEXT PRIMARY KEY,
  trust_score         REAL NOT NULL DEFAULT 0
    CHECK (trust_score >= 0 AND trust_score <= 100),
  factors_json        TEXT NOT NULL DEFAULT '{}',
  verification_count  INTEGER NOT NULL DEFAULT 0,
  last_verified_at    TEXT,
  computed_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_atp_trust_scores_score
  ON atp_trust_scores(trust_score DESC);
