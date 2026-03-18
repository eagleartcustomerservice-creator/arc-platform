-- Migration 106: Creator Sessions + Idempotency Keys
--
-- Server-managed sessions for creator portal (httpOnly cookie auth).
-- Replaces JWT-in-localStorage with server-side session records.
-- Also adds centralized idempotency key enforcement for financial mutations.

-- ── Creator Sessions ────────────────────────────────────────────────────────
-- Cookie contains only a random session ID; all state lives here.
-- session_hash = SHA-256(cookie_value) — raw cookie never stored.
-- csrf_token_hash = SHA-256(csrf_token) — for double-submit cookie CSRF defense.

CREATE TABLE IF NOT EXISTS creator_sessions (
  session_id     TEXT PRIMARY KEY,
  person_id      TEXT NOT NULL,
  session_hash   TEXT NOT NULL UNIQUE,
  csrf_token_hash TEXT NOT NULL,
  mfa_verified   INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at   TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at     TEXT NOT NULL,
  revoked_at     TEXT,
  ip_address     TEXT,
  user_agent     TEXT,
  FOREIGN KEY (person_id) REFERENCES people(person_id) ON DELETE CASCADE,
  CHECK (mfa_verified IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_creator_sessions_person
  ON creator_sessions(person_id);
CREATE INDEX IF NOT EXISTS idx_creator_sessions_hash
  ON creator_sessions(session_hash);
CREATE INDEX IF NOT EXISTS idx_creator_sessions_exp
  ON creator_sessions(expires_at) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_creator_sessions_active
  ON creator_sessions(person_id, revoked_at) WHERE revoked_at IS NULL;

-- ── Idempotency Keys ────────────────────────────────────────────────────────
-- Centralized idempotency enforcement for financial mutations.
-- Client sends Idempotency-Key header; middleware caches response for TTL.
-- Prevents double-payouts, double-charges, and webhook replay issues.

CREATE TABLE IF NOT EXISTS idempotency_keys (
  idempotency_key TEXT NOT NULL,
  person_id       TEXT NOT NULL,
  endpoint        TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'processing'
                    CHECK(status IN ('processing', 'completed', 'failed')),
  response_status INTEGER,
  response_body   TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at      TEXT NOT NULL,
  PRIMARY KEY (idempotency_key, person_id),
  FOREIGN KEY (person_id) REFERENCES people(person_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_idempotency_person
  ON idempotency_keys(person_id, endpoint);
CREATE INDEX IF NOT EXISTS idx_idempotency_expires
  ON idempotency_keys(expires_at);
