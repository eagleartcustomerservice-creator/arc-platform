-- Migration: Person-level token revocation timestamps
-- Purpose: Enables iat-based blanket token revocation so ALL tokens issued
--          before a revocation event are rejected, not just those whose JTIs
--          are already in the token_blacklist table.
-- Backward compat: Tokens issued before any revocation row exists continue
--          to work normally — behavior changes only after an operator calls
--          revokeAllForPerson() which writes/updates this table.

CREATE TABLE IF NOT EXISTS person_revocations (
  person_id          TEXT PRIMARY KEY,
  revoked_all_before TEXT NOT NULL,  -- ISO-8601 timestamp
  reason             TEXT NOT NULL,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (person_id) REFERENCES people(person_id)
);
