-- =============================================================================
-- 096 — Eagle preset-level printable margins
--
-- Locks printable width rules at the preset layer:
--   printable_width_in = roll_width_in - 2 * printable_margin_each_side_in
--
-- For Epson P9570 this defaults to 0.25" per side.
-- =============================================================================

ALTER TABLE eagle_print_presets
ADD COLUMN printable_margin_each_side_in REAL NOT NULL DEFAULT 0.25
CHECK (printable_margin_each_side_in >= 0.0 AND printable_margin_each_side_in <= 2.0);
