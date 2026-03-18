-- 062: MFA/TOTP tables for two-factor authentication (P7)

CREATE TABLE IF NOT EXISTS mfa_secrets (
  mfa_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL UNIQUE REFERENCES people(person_id),
  secret_base32 TEXT NOT NULL,
  algorithm TEXT NOT NULL DEFAULT 'SHA1',
  digits INTEGER NOT NULL DEFAULT 6,
  period INTEGER NOT NULL DEFAULT 30,
  verified_at TEXT,
  enabled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS mfa_backup_codes (
  code_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(person_id),
  code_hash TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mfa_backup_person ON mfa_backup_codes(person_id);

CREATE TABLE IF NOT EXISTS mfa_challenges (
  challenge_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','verified','expired')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  verified_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_mfa_challenges_session ON mfa_challenges(session_id);
CREATE INDEX IF NOT EXISTS idx_mfa_challenges_person ON mfa_challenges(person_id);
