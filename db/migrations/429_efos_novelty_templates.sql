-- Migration 429: EFOS Novelty Templates — Geometry Columns + 4 Materials + 20 Product Seeds
-- Adds geometry columns to efos_garment_templates, seeds 4 novelty materials with press and
-- ink density profiles, and seeds 20 novelty product templates (drinkware, home decor, accessories).

-- ── 1. Rebuild efos_sublimation_materials to add novelty substrate_surface values ──────────
-- SQLite does not support ALTER COLUMN / DROP CONSTRAINT so we rebuild.

PRAGMA foreign_keys = OFF;

CREATE TABLE IF NOT EXISTS efos_sublimation_materials_new (
  material_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  material_name         TEXT NOT NULL,
  material_mode         TEXT NOT NULL DEFAULT 'transfer_print'
    CHECK(material_mode IN ('transfer_print')),
  transfer_paper        TEXT NOT NULL,
  final_substrate       TEXT NOT NULL,
  substrate_surface     TEXT
    CHECK(substrate_surface IN (
      'gloss_white','matte_white','clear_aluminum','brushed_aluminum','fabric_polyester',
      'ceramic_white','stainless_coated','polymer_coated','hardboard_coated'
    )),
  transfer_icc_profile_id TEXT,
  substrate_icc_profile_id TEXT,
  dot_gain_factor       REAL DEFAULT 1.0,
  thermal_absorption    TEXT
    CHECK(thermal_absorption IN ('low','medium','high')),
  release_rate          REAL DEFAULT 1.0,
  status                TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','deprecated')),
  description           TEXT,
  created_by            TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO efos_sublimation_materials_new SELECT * FROM efos_sublimation_materials;

DROP TABLE efos_sublimation_materials;

ALTER TABLE efos_sublimation_materials_new RENAME TO efos_sublimation_materials;

CREATE INDEX IF NOT EXISTS idx_efos_sub_materials_status
  ON efos_sublimation_materials(status);

-- ── 2. Rebuild efos_garment_templates to add drinkware and home_decor to category CHECK ──
-- and add the new geometry columns in the same pass.

CREATE TABLE IF NOT EXISTS efos_garment_templates_new (
  template_id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  garment_type             TEXT NOT NULL,
  garment_label            TEXT NOT NULL,
  category                 TEXT NOT NULL
    CHECK(category IN ('tops','bottoms','activewear','accessories','drinkware','home_decor')),
  product_type             TEXT NOT NULL DEFAULT 'garment',
  geometry_type            TEXT DEFAULT 'flat',
  print_area_width_in      REAL,
  print_area_height_in     REAL,
  safe_zone_inset_in       REAL DEFAULT 0.125,
  bleed_in                 REAL DEFAULT 0.125,
  wrap_circumference_in    REAL,
  panels_json              TEXT NOT NULL DEFAULT '[]',
  size_chart_json          TEXT NOT NULL DEFAULT '{}',
  material_id              TEXT
    REFERENCES efos_sublimation_materials(material_id),
  status                   TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','deprecated')),
  created_at               TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at               TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO efos_garment_templates_new (
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status, created_at, updated_at
)
SELECT
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status, created_at, updated_at
FROM efos_garment_templates;

DROP TABLE efos_garment_templates;

ALTER TABLE efos_garment_templates_new RENAME TO efos_garment_templates;

CREATE INDEX IF NOT EXISTS idx_efos_garment_templates_category
  ON efos_garment_templates(category);
CREATE INDEX IF NOT EXISTS idx_efos_garment_templates_status
  ON efos_garment_templates(status);
CREATE INDEX IF NOT EXISTS idx_efos_garment_templates_product_type
  ON efos_garment_templates(product_type);

PRAGMA foreign_keys = ON;

-- ── 3. Seed 4 novelty materials ──────────────────────────────────────────────────────────

INSERT OR IGNORE INTO efos_sublimation_materials (
  material_id, material_name, material_mode, transfer_paper, final_substrate,
  substrate_surface, dot_gain_factor, thermal_absorption, release_rate,
  status, description, created_by
) VALUES
  ('mat-ceramic-001', 'Ceramic White', 'transfer_print', 'TexPrintXP',
   'Ceramic Substrate', 'ceramic_white', 1.02, 'high', 0.96,
   'active', 'White ceramic substrate — mugs, tiles, ornaments', 'system'),
  ('mat-stainless-001', 'Stainless Steel', 'transfer_print', 'TexPrintXP',
   'Stainless Coated Substrate', 'stainless_coated', 1.04, 'medium', 0.93,
   'active', 'Coated stainless steel — tumblers, water bottles', 'system'),
  ('mat-polymer-001', 'Plastic Polymer', 'transfer_print', 'TexPrintXP',
   'Polymer Coated Substrate', 'polymer_coated', 1.06, 'low', 0.90,
   'active', 'Polymer coated substrate — phone cases, keychains, kids cups', 'system'),
  ('mat-hardboard-001', 'Hardboard', 'transfer_print', 'TexPrintXP',
   'Hardboard Coated Substrate', 'hardboard_coated', 1.03, 'high', 0.95,
   'active', 'Hardboard coated substrate — coasters, puzzles, license plates', 'system');

-- ── 4. Seed press profiles (one per new material) ────────────────────────────────────────

INSERT OR IGNORE INTO efos_sublimation_press_profiles (
  press_profile_id, profile_name, material_id,
  press_temp_f, press_time_seconds, press_pressure, cooling_time_seconds,
  thermal_shift_r, thermal_shift_g, thermal_shift_b,
  gamma_correction, saturation_boost, thermal_profile_version,
  status, description, created_by
) VALUES
  ('sub_press_ceramic', 'Ceramic White — Standard', 'mat-ceramic-001',
   400, 60, 'medium', 120, 0.3, -0.1, 0.2, 1.0, 0, 1,
   'active', 'Standard press profile for ceramic substrate (400°F / 60s / medium)', 'system'),
  ('sub_press_stainless', 'Stainless Steel — Standard', 'mat-stainless-001',
   385, 55, 'medium', 90, 0.25, -0.08, 0.18, 1.0, 0, 1,
   'active', 'Standard press profile for coated stainless steel (385°F / 55s / medium)', 'system'),
  ('sub_press_polymer', 'Plastic Polymer — Standard', 'mat-polymer-001',
   375, 45, 'light', 60, 0.15, -0.05, 0.1, 1.0, 0, 1,
   'active', 'Standard press profile for polymer coated substrate (375°F / 45s / light)', 'system'),
  ('sub_press_hardboard', 'Hardboard — Standard', 'mat-hardboard-001',
   400, 60, 'heavy', 120, 0.35, -0.12, 0.25, 1.0, 0, 1,
   'active', 'Standard press profile for hardboard coated substrate (400°F / 60s / heavy)', 'system');

-- ── 5. Seed 6-channel ink density profiles (one per new material) ────────────────────────

INSERT OR IGNORE INTO efos_ink_density_profiles (
  ink_profile_id, material_id, device_profile_id,
  cyan_limit, magenta_limit, yellow_limit, black_limit,
  light_cyan_limit, light_magenta_limit,
  total_ink_limit, shadow_threshold, shadow_compression,
  status, description, created_by
) VALUES
  ('sub_ink_ceramic', 'mat-ceramic-001', NULL,
   0.94, 0.96, 0.92, 0.90, 0.87, 0.88, 3.30, 0.70, 0.85,
   'active', 'Ceramic White — 6-channel ink density limits (CMYK + Lc/Lm)', 'system'),
  ('sub_ink_stainless', 'mat-stainless-001', NULL,
   0.88, 0.90, 0.86, 0.82, 0.80, 0.82, 3.00, 0.65, 0.80,
   'active', 'Stainless Steel — 6-channel ink density limits (CMYK + Lc/Lm)', 'system'),
  ('sub_ink_polymer', 'mat-polymer-001', NULL,
   0.85, 0.87, 0.83, 0.80, 0.78, 0.80, 2.90, 0.60, 0.78,
   'active', 'Plastic Polymer — 6-channel ink density limits (CMYK + Lc/Lm)', 'system'),
  ('sub_ink_hardboard', 'mat-hardboard-001', NULL,
   0.92, 0.94, 0.90, 0.88, 0.85, 0.86, 3.20, 0.68, 0.82,
   'active', 'Hardboard — 6-channel ink density limits (CMYK + Lc/Lm)', 'system');

-- ── 6. Seed 20 novelty templates ─────────────────────────────────────────────────────────

-- ── Drinkware ──

-- 1. 11oz Coffee Mug
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in, wrap_circumference_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-mug-11oz', 'coffee_mug', '11oz Coffee Mug', 'drinkware', 'novelty',
  'cylindrical_wrap', 9.5, 3.75,
  0.125, 0.125, 9.5,
  '[]', '{}', 'mat-ceramic-001', 'active'
);

-- 2. 15oz Coffee Mug
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in, wrap_circumference_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-mug-15oz', 'coffee_mug', '15oz Coffee Mug', 'drinkware', 'novelty',
  'cylindrical_wrap', 9.5, 4.5,
  0.125, 0.125, 9.5,
  '[]', '{}', 'mat-ceramic-001', 'active'
);

-- 3. 20oz Skinny Tumbler
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in, wrap_circumference_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-tumbler-20oz', 'tumbler', '20oz Skinny Tumbler', 'drinkware', 'novelty',
  'cylindrical_wrap', 9.3, 8.25,
  0.25, 0.25, 9.3,
  '[]', '{}', 'mat-stainless-001', 'active'
);

-- 4. 30oz Tumbler
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in, wrap_circumference_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-tumbler-30oz', 'tumbler', '30oz Tumbler', 'drinkware', 'novelty',
  'cylindrical_wrap', 10.3, 8.75,
  0.125, 0.125, 10.3,
  '[]', '{}', 'mat-stainless-001', 'active'
);

-- 5. 12oz Kids Cup
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in, wrap_circumference_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-kids-cup', 'kids_cup', '12oz Kids Cup', 'drinkware', 'novelty',
  'cylindrical_wrap', 8.5, 3.5,
  0.125, 0.125, 8.5,
  '[]', '{}', 'mat-polymer-001', 'active'
);

-- 6. 16oz Pint Glass
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in, wrap_circumference_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-pint-glass', 'pint_glass', '16oz Pint Glass', 'drinkware', 'novelty',
  'tapered', 9.0, 5.5,
  0.125, 0.125, 9.0,
  '[]', '{}', 'mat-polymer-001', 'active'
);

-- 7. Wine Tumbler
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in, wrap_circumference_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-wine-tumbler', 'wine_tumbler', 'Wine Tumbler', 'drinkware', 'novelty',
  'cylindrical_wrap', 8.25, 4.0,
  0.125, 0.125, 8.25,
  '[]', '{}', 'mat-stainless-001', 'active'
);

-- 8. Water Bottle
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in, wrap_circumference_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-water-bottle', 'water_bottle', 'Water Bottle', 'drinkware', 'novelty',
  'tapered', 10.0, 7.0,
  0.125, 0.125, 10.0,
  '[]', '{}', 'mat-stainless-001', 'active'
);

-- ── Home & Décor ──

-- 9. Mouse Pad
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-mouse-pad', 'mouse_pad', 'Mouse Pad', 'home_decor', 'novelty',
  'flat', 9.0, 7.0,
  0.125, 0.125,
  '[]', '{}', 'mat-polyester-001', 'active'
);

-- 10. Coaster Round
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-coaster-round', 'coaster', 'Coaster Round', 'home_decor', 'novelty',
  'round', 4.0, 4.0,
  0.125, 0.125,
  '[]', '{}', 'mat-hardboard-001', 'active'
);

-- 11. Coaster Square
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-coaster-square', 'coaster', 'Coaster Square', 'home_decor', 'novelty',
  'flat', 4.0, 4.0,
  0.125, 0.125,
  '[]', '{}', 'mat-hardboard-001', 'active'
);

-- 12. Ceramic Tile 4"
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-tile-4', 'ceramic_tile', 'Ceramic Tile 4"', 'home_decor', 'novelty',
  'flat', 4.25, 4.25,
  0.0, 0.0,
  '[]', '{}', 'mat-ceramic-001', 'active'
);

-- 13. Ceramic Tile 6"
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-tile-6', 'ceramic_tile', 'Ceramic Tile 6"', 'home_decor', 'novelty',
  'flat', 6.0, 6.0,
  0.0, 0.0,
  '[]', '{}', 'mat-ceramic-001', 'active'
);

-- 14. Ornament Round
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-ornament', 'ornament', 'Ornament Round', 'home_decor', 'novelty',
  'round', 3.0, 3.0,
  0.125, 0.125,
  '[]', '{}', 'mat-ceramic-001', 'active'
);

-- 15. Jigsaw Puzzle 252pc
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-puzzle-252', 'jigsaw_puzzle', 'Jigsaw Puzzle 252pc', 'home_decor', 'novelty',
  'flat', 14.0, 20.0,
  0.25, 0.25,
  '[]', '{}', 'mat-hardboard-001', 'active'
);

-- ── Accessories ──

-- 16. Phone Case
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-phone-case', 'phone_case', 'Phone Case', 'accessories', 'novelty',
  'flat', 3.0, 5.5,
  0.125, 0.125,
  '[]', '{}', 'mat-polymer-001', 'active'
);

-- 17. Keychain Round
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-keychain', 'keychain', 'Keychain Round', 'accessories', 'novelty',
  'round', 2.25, 2.25,
  0.125, 0.125,
  '[]', '{}', 'mat-polymer-001', 'active'
);

-- 18. License Plate
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-license-plate', 'license_plate', 'License Plate', 'accessories', 'novelty',
  'flat', 6.0, 12.0,
  0.25, 0.25,
  '[]', '{}', 'mat-hardboard-001', 'active'
);

-- 19. Pillow Cover 16"
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-pillow-16', 'pillow_cover', 'Pillow Cover 16"', 'accessories', 'novelty',
  'flat', 16.0, 16.0,
  0.5, 0.5,
  '[]', '{}', 'mat-polyester-001', 'active'
);

-- 20. Garden Flag
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category, product_type,
  geometry_type, print_area_width_in, print_area_height_in,
  safe_zone_inset_in, bleed_in,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tmpl-garden-flag', 'garden_flag', 'Garden Flag', 'accessories', 'novelty',
  'flat', 12.0, 18.0,
  0.5, 0.5,
  '[]', '{}', 'mat-polyester-001', 'active'
);
