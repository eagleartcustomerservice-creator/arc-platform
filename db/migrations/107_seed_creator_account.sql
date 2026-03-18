-- Migration 107: Seed Creator Portal Demo Account
--
-- Provides a working creator account for the artist portal login.
-- Password: Creator2026!  (scrypt-v1, 64-byte key)
--
-- This seed is idempotent (INSERT OR IGNORE).

-- ── Demo Creator Person ───────────────────────────────────────────────────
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
) VALUES (
  'creator_demo_001',
  'artist',
  'Maya Chen',
  'maya@arccreator.com',
  1,
  'established',
  '["artist"]',
  datetime('now'),
  datetime('now')
);

-- ── Credentials (scrypt-v1 hash of "Creator2026!") ────────────────────────
INSERT OR IGNORE INTO person_credentials (
  person_id,
  password_hash,
  password_salt,
  password_algorithm,
  failed_attempts,
  locked_until,
  last_verified_at,
  disabled_at,
  created_at,
  updated_at
) VALUES (
  'creator_demo_001',
  'cc70d3a8aa60f28c9c78f738f65d4d743d5bdd4a6405cd673ddcf8c73aa0acc9e1762e3fa190125be42977dc58845d4541db1b9f5b1dff973b4dbb17edf4847a',
  '51f290b350481264068c332fa3886123',
  'scrypt-v1',
  0,
  NULL,
  NULL,
  NULL,
  datetime('now'),
  datetime('now')
);
