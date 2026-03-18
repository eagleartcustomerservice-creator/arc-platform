-- Migration 393: Seed Gallery Exchange Collector Demo Account
--
-- Provides a working collector account for the Gallery Exchange portal login.
-- Person ID: collector1
-- Password:  Collect0r!2026  (scrypt-v1, 64-byte key)
--
-- This seed is idempotent (INSERT OR IGNORE).

-- ── Demo Collector Person ───────────────────────────────────────────────────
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
  'collector1',
  'collector',
  'Alex Rivera',
  'alex@galleryexchange.com',
  1,
  'established',
  '["collector"]',
  datetime('now'),
  datetime('now')
);

-- ── Credentials (scrypt-v1 hash of "Collect0r!2026") ────────────────────────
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
  'collector1',
  'ac15d8cb9d991d5cd29d87dddf5e7b5748511e0cb2f231c8dd87ad2ac560fa69e2c17576f0ab8affadc7faa493db6a6b799eaacae20a2a8fa9ebeee9327709c4',
  'c3fb7705c27a9c2e5207c464b05f84eb',
  'scrypt-v1',
  0,
  NULL,
  NULL,
  NULL,
  datetime('now'),
  datetime('now')
);
