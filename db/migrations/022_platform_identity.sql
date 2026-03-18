-- Migration 019: Platform Identity Seed
-- Purpose: Provide a stable platform actor for ledger entries (fees/payouts) without NULL person references.

INSERT OR IGNORE INTO people (
  person_id,
  identity_type,
  full_name,
  email,
  verified,
  tier,
  created_at,
  updated_at
) VALUES (
  'platform',
  'institutional',
  'ARC Platform',
  NULL,
  1,
  'institutional',
  datetime('now'),
  datetime('now')
);

