-- Password reset tokens — time-limited, single-use tokens for self-service password recovery.
-- Token stored as SHA-256 hash (raw token never persists in DB).

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  person_id  TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  used_at    TEXT,
  used_ip    TEXT
);

CREATE INDEX IF NOT EXISTS idx_prt_person  ON password_reset_tokens(person_id);
CREATE INDEX IF NOT EXISTS idx_prt_expires ON password_reset_tokens(expires_at);
