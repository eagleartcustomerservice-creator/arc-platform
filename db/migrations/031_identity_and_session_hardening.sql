PRAGMA foreign_keys = ON;

-- Identity hardening: explicit wallet and operator-assigned role overrides.
ALTER TABLE people ADD COLUMN wallet_address TEXT;
ALTER TABLE people ADD COLUMN role_overrides_json TEXT;

-- Session hygiene: faster per-user active session listing/revocation.
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_person_revoked
  ON refresh_tokens(person_id, revoked_at, expires_at);
