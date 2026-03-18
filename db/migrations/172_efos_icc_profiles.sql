-- ─────────────────────────────────────────────────────────────────
-- 172  ICC Profile Registry — Color Management Foundation
--
-- Stores ICC profile metadata and file references for the EFOS
-- color management pipeline. Profiles are loaded at startup and
-- cached in memory; the DB is the source of truth for which
-- profiles are available and their properties.
--
-- Profiles are immutable once registered (sha256 is the identity).
-- status lifecycle: active → deprecated (soft retirement).
-- ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_icc_profiles (
  profile_id         TEXT PRIMARY KEY,

  -- Human-readable
  name               TEXT NOT NULL,           -- e.g. "Adobe RGB (1998)"
  description        TEXT,

  -- Classification
  color_space        TEXT NOT NULL,           -- "RGB" | "CMYK" | "Gray" | "Lab"
  profile_class      TEXT NOT NULL,           -- "input" | "display" | "output" | "link" | "abstract"
  rendering_intent   TEXT NOT NULL DEFAULT 'relative_colorimetric',
    -- "perceptual" | "relative_colorimetric" | "saturation" | "absolute_colorimetric"

  -- File reference
  file_path          TEXT NOT NULL,           -- relative to DATA_DIR/icc/ e.g. "rgb/AdobeRGB1998.icc"
  file_size_bytes    INTEGER NOT NULL,
  sha256             TEXT NOT NULL UNIQUE,    -- content hash = identity

  -- ICC header metadata (parsed on register)
  icc_version        TEXT,                    -- e.g. "2.1.0", "4.3.0"
  pcs                TEXT,                    -- Profile Connection Space: "XYZ" | "Lab"
  white_point        TEXT,                    -- JSON [X, Y, Z] of mediaWhitePoint tag

  -- Pipeline role
  role               TEXT NOT NULL DEFAULT 'source',
    -- "source"     = input/working space profile (AdobeRGB, sRGB, ProPhoto)
    -- "device"     = printer/output device profile (FOGRA, SWOP, GRACoL)
    -- "proof"      = softproofing simulation profile
    -- "working"    = internal working space (usually PCS or wide-gamut)

  -- Lifecycle
  status             TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'deprecated')),

  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_icc_profiles_color_space
  ON efos_icc_profiles(color_space);

CREATE INDEX IF NOT EXISTS idx_icc_profiles_role
  ON efos_icc_profiles(role);

CREATE INDEX IF NOT EXISTS idx_icc_profiles_status
  ON efos_icc_profiles(status);

-- ── Default color pipeline configuration ─────────────────────────

CREATE TABLE IF NOT EXISTS efos_color_pipeline_config (
  config_id          TEXT PRIMARY KEY DEFAULT 'default',

  -- Active profile references (profile_id from efos_icc_profiles)
  source_profile_id  TEXT,            -- working/input space (e.g. AdobeRGB1998)
  device_profile_id  TEXT,            -- output device profile (e.g. a FOGRA profile)
  proof_profile_id   TEXT,            -- optional softproof target

  -- Transform settings
  rendering_intent   TEXT NOT NULL DEFAULT 'relative_colorimetric',
  black_point_comp   INTEGER NOT NULL DEFAULT 1,   -- boolean: 1 = enable BPC
  high_res_precalc   INTEGER NOT NULL DEFAULT 1,   -- boolean: 1 = HIGHRESPRECALC flag

  -- Pipeline mode
  mode               TEXT NOT NULL DEFAULT 'identity'
    CHECK (mode IN ('identity', 'icc_v1')),
    -- "identity" = pass-through (FEP default)
    -- "icc_v1"   = full ICC PCS transform via LittleCMS

  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL
);
