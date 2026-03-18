PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS person_credentials (
  person_id TEXT PRIMARY KEY,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_algorithm TEXT NOT NULL DEFAULT 'scrypt-v1',
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  last_verified_at TEXT,
  disabled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(person_id) REFERENCES people(person_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_person_credentials_lockout
  ON person_credentials(locked_until, disabled_at);
