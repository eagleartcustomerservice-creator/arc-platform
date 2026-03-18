-- Migration 017: Holder Rewards Idempotency + Vocabulary Fix
-- Purpose:
--  - Enforce docs/TOKEN-TIERS.md invariant: no duplicate unlocks for the same (token_id, person_id, privilege_level).
--  - Remove overly-restrictive CHECK on holder_rewards.reward_type so it can store privilege_level identifiers
--    from token_utility_grants (e.g., 'editorial', 'early_drop_access', etc.).

-- Rebuild table to drop the CHECK constraint (SQLite cannot ALTER CHECK constraints in place).
CREATE TABLE holder_rewards_new (
  reward_id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  days_held INTEGER NOT NULL,
  reward_type TEXT NOT NULL,
  unlocked_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE CASCADE,
  FOREIGN KEY(person_id) REFERENCES people(person_id)
);

INSERT INTO holder_rewards_new (reward_id, token_id, person_id, days_held, reward_type, unlocked_at)
SELECT reward_id, token_id, person_id, days_held, reward_type, unlocked_at
FROM holder_rewards;

DROP TABLE holder_rewards;
ALTER TABLE holder_rewards_new RENAME TO holder_rewards;

-- Remove any accidental duplicates before enforcing the unique index.
DELETE FROM holder_rewards
WHERE rowid NOT IN (
  SELECT MIN(rowid)
  FROM holder_rewards
  GROUP BY token_id, person_id, reward_type
);

CREATE INDEX IF NOT EXISTS idx_holder_rewards_token ON holder_rewards(token_id);
CREATE INDEX IF NOT EXISTS idx_holder_rewards_person ON holder_rewards(person_id);
CREATE INDEX IF NOT EXISTS idx_holder_rewards_type ON holder_rewards(reward_type);

-- Enforce idempotency per docs/TOKEN-TIERS.md
CREATE UNIQUE INDEX IF NOT EXISTS idx_holder_rewards_idempotency
  ON holder_rewards(token_id, person_id, reward_type);
