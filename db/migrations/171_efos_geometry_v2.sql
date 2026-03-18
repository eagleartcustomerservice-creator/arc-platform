-- Option A: Geometry v2 + Color pipeline metadata
-- Adds canonical inches-to-pixels geometry fields, fit mode, and color
-- pipeline tracking columns to efos_print_jobs.
--
-- Design decisions locked per Option A §7:
--   - width_px = round(width_in * dpi)  — canonical formula
--   - height_px = round(height_in * dpi) — canonical formula
--   - fit_mode  = exact | fit | fill     — EFOS owns all modes, OS does nothing
--   - color_lane = S | A | P            — Standard / Alternate / Pass-through
--   - calibration_lut_version           — tracks which LUT was applied (identity now)

ALTER TABLE efos_print_jobs ADD COLUMN width_in REAL DEFAULT NULL;
ALTER TABLE efos_print_jobs ADD COLUMN height_in REAL DEFAULT NULL;
ALTER TABLE efos_print_jobs ADD COLUMN fit_mode TEXT DEFAULT NULL
  CHECK (fit_mode IS NULL OR fit_mode IN ('exact', 'fit', 'fill'));

-- Color pipeline fields
ALTER TABLE efos_print_jobs ADD COLUMN input_color_profile_status TEXT DEFAULT NULL;
  -- 'present' | 'missing' | 'quarantined'
ALTER TABLE efos_print_jobs ADD COLUMN color_lane TEXT DEFAULT NULL;
  -- 'S' (Standard — has ICC profile) | 'A' (Alternate) | 'P' (Pass-through — no profile)
ALTER TABLE efos_print_jobs ADD COLUMN calibration_lut_version TEXT DEFAULT NULL;
  -- 'identity_lut_v1' now; real LUT version when calibration engine is loaded
