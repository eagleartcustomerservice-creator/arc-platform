-- ─────────────────────────────────────────────────────────────────────────────
-- 270  Print Job Layout Fields
--
--      Adds per-job layout and finishing columns so the eagle portal
--      print-submit selections actually persist to the database:
--
--        border_size_in  — border width in inches (0 = bleed)
--        border_color    — 'white' | 'black'
--        crop_marks      — 1 = draw crop/trim marks
--        roll_width_in   — substrate roll width (17/24/36/44)
--        cut_mode        — 'cut' (sheet cutter) | 'roll' (no cut)
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE efos_print_jobs ADD COLUMN border_size_in  REAL;
ALTER TABLE efos_print_jobs ADD COLUMN border_color    TEXT CHECK(border_color IN ('white','black'));
ALTER TABLE efos_print_jobs ADD COLUMN crop_marks      INTEGER DEFAULT 0;
ALTER TABLE efos_print_jobs ADD COLUMN roll_width_in   REAL;
ALTER TABLE efos_print_jobs ADD COLUMN cut_mode        TEXT CHECK(cut_mode IN ('cut','roll'));
