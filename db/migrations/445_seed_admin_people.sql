-- Migration 445: Seed people rows for admin dev accounts
--
-- Migration 442 seeded person_credentials for admin1 and person_admin
-- but the login flow checks the `people` table first — those rows were missing.
--
-- This migration is idempotent (INSERT OR IGNORE).

INSERT OR IGNORE INTO people (
  person_id,
  identity_type,
  full_name,
  email,
  verified,
  tier,
  role_overrides_json,
  created_at,
  updated_at
) VALUES
  (
    'admin1',
    'institutional',
    'Admin User',
    'admin1@arc.local',
    1,
    'institutional',
    '["admin"]',
    datetime('now'),
    datetime('now')
  ),
  (
    'person_admin',
    'institutional',
    'Platform Admin',
    'person_admin@arc.local',
    1,
    'institutional',
    '["admin"]',
    datetime('now'),
    datetime('now')
  );
