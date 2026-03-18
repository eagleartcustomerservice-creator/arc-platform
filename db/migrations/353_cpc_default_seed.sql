-- Seed: Default CPC + ICC profile for CMS session creation
--
-- The chroma capture portal creates CMS sessions which require an approved CPC.
-- This seeds a default AdobeRGB profile and CPC so sessions can be created
-- without requiring manual CPC setup first.

-- ── Default ICC Profile (AdobeRGB 1998) ──────────────────────────────────
INSERT OR IGNORE INTO profiles (
  sha256, label, kind, bytes, object_key,
  approval_state, uploaded_by, uploaded_at,
  approved_by, approved_at
) VALUES (
  '304f569a83c1e5eddaddac54e99ed03339333db013738bb499ab64f049887e28',
  'AdobeRGB 1998',
  'icc_rgb',
  560,
  'profiles/icc/AdobeRGB1998.icc',
  'approved',
  'system',
  '2026-01-01T00:00:00.000Z',
  'system',
  '2026-01-01T00:00:00.000Z'
);

-- ── Default CPC (AdobeRGB working space) ─────────────────────────────────
INSERT OR IGNORE INTO cpc (
  id, label, working_space, output_profile_sha256,
  approval_state, created_by, created_at,
  approved_by, approved_at
) VALUES (
  'cpc_default_adobergb_v1',
  'Default AdobeRGB 1998',
  'AdobeRGB1998',
  '304f569a83c1e5eddaddac54e99ed03339333db013738bb499ab64f049887e28',
  'approved',
  'system',
  '2026-01-01T00:00:00.000Z',
  'system',
  '2026-01-01T00:00:00.000Z'
);
