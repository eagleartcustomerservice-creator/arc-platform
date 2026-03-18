-- Adjustment LUT cache — content-addressed storage for generated 3D LUTs
-- (HSL, vibrance, color grading). Keyed by SHA-256 of canonical params JSON.

CREATE TABLE IF NOT EXISTS cms_adjustment_luts (
  params_hash   TEXT PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('hsl_v1','vibrance_v1','color_grade_v1')),
  size          INTEGER NOT NULL,
  params_json   TEXT NOT NULL,
  object_key    TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cms_adj_luts_kind ON cms_adjustment_luts(kind);
