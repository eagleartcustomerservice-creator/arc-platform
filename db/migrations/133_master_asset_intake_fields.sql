-- Migration 133: Add intake fields to master_assets for artwork identification
-- artist_name stores "Last, First" format for the artwork's attributed artist
-- original_width_in / original_height_in store the physical dimensions in inches

ALTER TABLE master_assets ADD COLUMN artist_name TEXT;
ALTER TABLE master_assets ADD COLUMN original_width_in REAL;
ALTER TABLE master_assets ADD COLUMN original_height_in REAL;
