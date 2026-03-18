-- 064: Access token blacklist for immediate revocation
-- Stores JTI (JWT ID) of revoked access tokens until their natural expiry.
-- Periodically cleaned by TokenBlacklistService.sweepExpired().

CREATE TABLE IF NOT EXISTS token_blacklist (
  jti TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  revoked_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(reason IN ('logout', 'password_change', 'admin_revoke', 'session_revoke', 'compromise'))
);

CREATE INDEX IF NOT EXISTS idx_token_blacklist_expires ON token_blacklist(expires_at);
CREATE INDEX IF NOT EXISTS idx_token_blacklist_person ON token_blacklist(person_id);
