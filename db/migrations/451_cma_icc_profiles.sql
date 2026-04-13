-- db/migrations/451_cma_icc_profiles.sql
-- ICC color profiles used for print-accurate color management.
-- Built-in profiles: sRGB, AdobeRGB, USWebCoatedSWOP.

CREATE TABLE IF NOT EXISTS cma_icc_profiles (
  profile_id      TEXT PRIMARY KEY,
  profile_key     TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  file_path       TEXT NOT NULL,
  is_builtin      INTEGER NOT NULL DEFAULT 1,
  owner_person_id TEXT DEFAULT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Seed built-in profiles
INSERT OR IGNORE INTO cma_icc_profiles (profile_id, profile_key, name, file_path, is_builtin, created_at)
VALUES
  ('icc-srgb',    'sRGB',              'sRGB IEC61966-2.1',     '/assets/icc/sRGB.icc',              1, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('icc-argb',    'AdobeRGB',          'Adobe RGB (1998)',       '/assets/icc/AdobeRGB1998.icc',      1, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('icc-swop',    'USWebCoatedSWOP',   'US Web Coated (SWOP)',   '/assets/icc/USWebCoatedSWOP.icc',   1, strftime('%Y-%m-%dT%H:%M:%fZ','now'));
