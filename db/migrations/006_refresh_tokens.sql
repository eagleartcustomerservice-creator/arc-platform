PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS refresh_tokens (
  jti TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  issued_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  rotated_at TEXT,
  replaced_by_jti TEXT,
  ip TEXT,
  user_agent TEXT,
  FOREIGN KEY(person_id) REFERENCES people(person_id) ON DELETE CASCADE,
  FOREIGN KEY(replaced_by_jti) REFERENCES refresh_tokens(jti) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_refresh_tokens_hash ON refresh_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_person_session ON refresh_tokens(person_id, session_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires ON refresh_tokens(expires_at);
