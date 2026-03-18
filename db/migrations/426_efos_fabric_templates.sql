-- Migration 426: EFOS Fabric Templates — Garment Templates + Polyester Material
-- Adds garment template library, extends sublimation materials for fabric/polyester,
-- and adds fabric_config_json to sublimation jobs for multi-panel garment builds.

-- ── Extend efos_sublimation_materials to support fabric substrate_surface ──
-- SQLite does not support ALTER COLUMN / DROP CONSTRAINT, so we rebuild the table
-- to add 'fabric_polyester' to the substrate_surface CHECK.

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
      'gloss_white','matte_white','clear_aluminum','brushed_aluminum','fabric_polyester'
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

PRAGMA foreign_keys = ON;

-- ── Garment Templates ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_garment_templates (
  template_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  garment_type    TEXT NOT NULL,
  garment_label   TEXT NOT NULL,
  category        TEXT NOT NULL
    CHECK(category IN ('tops','bottoms','activewear','accessories')),
  panels_json     TEXT NOT NULL DEFAULT '[]',
  size_chart_json TEXT NOT NULL DEFAULT '{}',
  material_id     TEXT
    REFERENCES efos_sublimation_materials(material_id),
  status          TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','deprecated')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_efos_garment_templates_category
  ON efos_garment_templates(category);
CREATE INDEX IF NOT EXISTS idx_efos_garment_templates_status
  ON efos_garment_templates(status);

-- ── Add fabric_config_json to efos_sublimation_jobs ──────────────────────────
ALTER TABLE efos_sublimation_jobs ADD COLUMN fabric_config_json TEXT;

-- ── Seed: Polyester Fabric Material ─────────────────────────────────────────
INSERT OR IGNORE INTO efos_sublimation_materials (
  material_id, material_name, material_mode, transfer_paper, final_substrate,
  substrate_surface, dot_gain_factor, thermal_absorption, release_rate,
  status, description, created_by
) VALUES (
  'mat-polyester-001',
  'Polyester Fabric',
  'transfer_print',
  'TexPrintXP',
  'Polyester Garment',
  'fabric_polyester',
  1.08,
  'medium',
  0.92,
  'active',
  'High-performance polyester fabric — optimised for all-over garment sublimation',
  'system'
);

-- ── Seed: Polyester Press Profile ────────────────────────────────────────────
INSERT OR IGNORE INTO efos_sublimation_press_profiles (
  press_profile_id, profile_name, material_id,
  press_temp_f, press_time_seconds, press_pressure, cooling_time_seconds,
  thermal_shift_r, thermal_shift_g, thermal_shift_b,
  gamma_correction, saturation_boost, thermal_profile_version,
  status, description, created_by
) VALUES (
  'sub_press_polyester',
  'Polyester Fabric — Standard',
  'mat-polyester-001',
  400, 60, 'medium', 90,
  0.2, -0.05, 0.15,
  1.0, 0, 1,
  'active',
  'Standard press profile for polyester garment sublimation (400°F / 60s / medium)',
  'system'
);

-- ── Seed: Polyester 6-Channel Ink Density Profile ───────────────────────────
INSERT OR IGNORE INTO efos_ink_density_profiles (
  ink_profile_id, material_id, device_profile_id,
  cyan_limit, magenta_limit, yellow_limit, black_limit,
  light_cyan_limit, light_magenta_limit,
  total_ink_limit, shadow_threshold, shadow_compression,
  status, description, created_by
) VALUES (
  'sub_ink_polyester',
  'mat-polyester-001',
  NULL,
  0.90, 0.92, 0.88, 0.85,
  0.82, 0.84,
  3.10, 0.68, 0.82,
  'active',
  'Polyester Fabric — 6-channel ink density limits (CMYK + Lc/Lm)',
  'system'
);

-- ── Seed: 10 Garment Templates ───────────────────────────────────────────────

-- 1. T-Shirt (tops)
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tpl-tshirt-001', 't_shirt', 'Classic T-Shirt', 'tops',
  '[
    {"panel":"front","label":"Front Body"},
    {"panel":"back","label":"Back Body"},
    {"panel":"left_sleeve","label":"Left Sleeve"},
    {"panel":"right_sleeve","label":"Right Sleeve"}
  ]',
  '{
    "XS":  {"front":{"w":16,"h":25},"back":{"w":16,"h":25},"left_sleeve":{"w":6,"h":13},"right_sleeve":{"w":6,"h":13}},
    "S":   {"front":{"w":17,"h":26},"back":{"w":17,"h":26},"left_sleeve":{"w":6.5,"h":14},"right_sleeve":{"w":6.5,"h":14}},
    "M":   {"front":{"w":18,"h":28},"back":{"w":18,"h":28},"left_sleeve":{"w":7,"h":15},"right_sleeve":{"w":7,"h":15}},
    "L":   {"front":{"w":20,"h":29},"back":{"w":20,"h":29},"left_sleeve":{"w":7.5,"h":15.5},"right_sleeve":{"w":7.5,"h":15.5}},
    "XL":  {"front":{"w":22,"h":30},"back":{"w":22,"h":30},"left_sleeve":{"w":8,"h":16},"right_sleeve":{"w":8,"h":16}},
    "2XL": {"front":{"w":24,"h":31},"back":{"w":24,"h":31},"left_sleeve":{"w":8.5,"h":16.5},"right_sleeve":{"w":8.5,"h":16.5}},
    "3XL": {"front":{"w":26,"h":32},"back":{"w":26,"h":32},"left_sleeve":{"w":9,"h":17},"right_sleeve":{"w":9,"h":17}}
  }',
  'mat-polyester-001', 'active'
);

-- 2. Long Sleeve (tops)
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tpl-longsleeve-001', 'long_sleeve', 'Long Sleeve Shirt', 'tops',
  '[
    {"panel":"front","label":"Front Body"},
    {"panel":"back","label":"Back Body"},
    {"panel":"left_sleeve","label":"Left Sleeve"},
    {"panel":"right_sleeve","label":"Right Sleeve"}
  ]',
  '{
    "XS":  {"front":{"w":16,"h":25},"back":{"w":16,"h":25},"left_sleeve":{"w":5.5,"h":24},"right_sleeve":{"w":5.5,"h":24}},
    "S":   {"front":{"w":17,"h":26},"back":{"w":17,"h":26},"left_sleeve":{"w":6,"h":25},"right_sleeve":{"w":6,"h":25}},
    "M":   {"front":{"w":18,"h":28},"back":{"w":18,"h":28},"left_sleeve":{"w":6.5,"h":26},"right_sleeve":{"w":6.5,"h":26}},
    "L":   {"front":{"w":20,"h":29},"back":{"w":20,"h":29},"left_sleeve":{"w":7,"h":27},"right_sleeve":{"w":7,"h":27}},
    "XL":  {"front":{"w":22,"h":30},"back":{"w":22,"h":30},"left_sleeve":{"w":7.5,"h":27.5},"right_sleeve":{"w":7.5,"h":27.5}},
    "2XL": {"front":{"w":24,"h":31},"back":{"w":24,"h":31},"left_sleeve":{"w":8,"h":28},"right_sleeve":{"w":8,"h":28}},
    "3XL": {"front":{"w":26,"h":32},"back":{"w":26,"h":32},"left_sleeve":{"w":8.5,"h":29},"right_sleeve":{"w":8.5,"h":29}}
  }',
  'mat-polyester-001', 'active'
);

-- 3. Hoodie (tops)
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tpl-hoodie-001', 'hoodie', 'Pullover Hoodie', 'tops',
  '[
    {"panel":"front","label":"Front Body"},
    {"panel":"back","label":"Back Body"},
    {"panel":"hood","label":"Hood"},
    {"panel":"left_sleeve","label":"Left Sleeve"},
    {"panel":"right_sleeve","label":"Right Sleeve"},
    {"panel":"kangaroo_pocket","label":"Kangaroo Pocket"}
  ]',
  '{
    "XS":  {"front":{"w":17,"h":27},"back":{"w":17,"h":27},"hood":{"w":14,"h":12},"left_sleeve":{"w":5.5,"h":26},"right_sleeve":{"w":5.5,"h":26},"kangaroo_pocket":{"w":10,"h":7}},
    "S":   {"front":{"w":18,"h":28},"back":{"w":18,"h":28},"hood":{"w":15,"h":12.5},"left_sleeve":{"w":6,"h":26.5},"right_sleeve":{"w":6,"h":26.5},"kangaroo_pocket":{"w":11,"h":7}},
    "M":   {"front":{"w":20,"h":29},"back":{"w":20,"h":29},"hood":{"w":16,"h":13},"left_sleeve":{"w":6.5,"h":27},"right_sleeve":{"w":6.5,"h":27},"kangaroo_pocket":{"w":12,"h":7.5}},
    "L":   {"front":{"w":22,"h":30},"back":{"w":22,"h":30},"hood":{"w":17,"h":13.5},"left_sleeve":{"w":7,"h":27.5},"right_sleeve":{"w":7,"h":27.5},"kangaroo_pocket":{"w":13,"h":8}},
    "XL":  {"front":{"w":24,"h":31},"back":{"w":24,"h":31},"hood":{"w":18,"h":14},"left_sleeve":{"w":7.5,"h":28},"right_sleeve":{"w":7.5,"h":28},"kangaroo_pocket":{"w":14,"h":8}},
    "2XL": {"front":{"w":26,"h":32},"back":{"w":26,"h":32},"hood":{"w":19,"h":14.5},"left_sleeve":{"w":8,"h":28.5},"right_sleeve":{"w":8,"h":28.5},"kangaroo_pocket":{"w":14,"h":8.5}},
    "3XL": {"front":{"w":28,"h":33},"back":{"w":28,"h":33},"hood":{"w":20,"h":15},"left_sleeve":{"w":8.5,"h":29},"right_sleeve":{"w":8.5,"h":29},"kangaroo_pocket":{"w":15,"h":9}}
  }',
  'mat-polyester-001', 'active'
);

-- 4. Tank Top (tops)
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tpl-tanktop-001', 'tank_top', 'Athletic Tank Top', 'tops',
  '[
    {"panel":"front","label":"Front Body"},
    {"panel":"back","label":"Back Body"}
  ]',
  '{
    "XS":  {"front":{"w":14,"h":24},"back":{"w":14,"h":24}},
    "S":   {"front":{"w":15,"h":25},"back":{"w":15,"h":25}},
    "M":   {"front":{"w":16,"h":26},"back":{"w":16,"h":26}},
    "L":   {"front":{"w":18,"h":27},"back":{"w":18,"h":27}},
    "XL":  {"front":{"w":20,"h":28},"back":{"w":20,"h":28}},
    "2XL": {"front":{"w":22,"h":29},"back":{"w":22,"h":29}},
    "3XL": {"front":{"w":24,"h":30},"back":{"w":24,"h":30}}
  }',
  'mat-polyester-001', 'active'
);

-- 5. Leggings (activewear)
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tpl-leggings-001', 'leggings', 'Full-Length Leggings', 'activewear',
  '[
    {"panel":"left_leg","label":"Left Leg"},
    {"panel":"right_leg","label":"Right Leg"},
    {"panel":"waistband","label":"Waistband"}
  ]',
  '{
    "XS":  {"left_leg":{"w":9,"h":36},"right_leg":{"w":9,"h":36},"waistband":{"w":24,"h":3}},
    "S":   {"left_leg":{"w":10,"h":37},"right_leg":{"w":10,"h":37},"waistband":{"w":26,"h":3}},
    "M":   {"left_leg":{"w":11,"h":38},"right_leg":{"w":11,"h":38},"waistband":{"w":28,"h":3.5}},
    "L":   {"left_leg":{"w":12,"h":39},"right_leg":{"w":12,"h":39},"waistband":{"w":30,"h":3.5}},
    "XL":  {"left_leg":{"w":13,"h":40},"right_leg":{"w":13,"h":40},"waistband":{"w":32,"h":4}},
    "2XL": {"left_leg":{"w":14,"h":41},"right_leg":{"w":14,"h":41},"waistband":{"w":34,"h":4}},
    "3XL": {"left_leg":{"w":15,"h":42},"right_leg":{"w":15,"h":42},"waistband":{"w":36,"h":4}}
  }',
  'mat-polyester-001', 'active'
);

-- 6. Shorts (activewear)
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tpl-shorts-001', 'shorts', 'Athletic Shorts', 'activewear',
  '[
    {"panel":"front_left","label":"Front Left Panel"},
    {"panel":"front_right","label":"Front Right Panel"},
    {"panel":"back_left","label":"Back Left Panel"},
    {"panel":"back_right","label":"Back Right Panel"}
  ]',
  '{
    "XS":  {"front_left":{"w":9,"h":14},"front_right":{"w":9,"h":14},"back_left":{"w":9,"h":14},"back_right":{"w":9,"h":14}},
    "S":   {"front_left":{"w":10,"h":15},"front_right":{"w":10,"h":15},"back_left":{"w":10,"h":15},"back_right":{"w":10,"h":15}},
    "M":   {"front_left":{"w":11,"h":15},"front_right":{"w":11,"h":15},"back_left":{"w":11,"h":15},"back_right":{"w":11,"h":15}},
    "L":   {"front_left":{"w":12,"h":16},"front_right":{"w":12,"h":16},"back_left":{"w":12,"h":16},"back_right":{"w":12,"h":16}},
    "XL":  {"front_left":{"w":13,"h":16},"front_right":{"w":13,"h":16},"back_left":{"w":13,"h":16},"back_right":{"w":13,"h":16}},
    "2XL": {"front_left":{"w":14,"h":17},"front_right":{"w":14,"h":17},"back_left":{"w":14,"h":17},"back_right":{"w":14,"h":17}},
    "3XL": {"front_left":{"w":15,"h":18},"front_right":{"w":15,"h":18},"back_left":{"w":15,"h":18},"back_right":{"w":15,"h":18}}
  }',
  'mat-polyester-001', 'active'
);

-- 7. Joggers (activewear)
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tpl-joggers-001', 'joggers', 'Athletic Joggers', 'activewear',
  '[
    {"panel":"left_leg","label":"Left Leg"},
    {"panel":"right_leg","label":"Right Leg"},
    {"panel":"waistband","label":"Waistband"},
    {"panel":"left_cuff","label":"Left Cuff"},
    {"panel":"right_cuff","label":"Right Cuff"}
  ]',
  '{
    "XS":  {"left_leg":{"w":10,"h":34},"right_leg":{"w":10,"h":34},"waistband":{"w":24,"h":3},"left_cuff":{"w":7,"h":4},"right_cuff":{"w":7,"h":4}},
    "S":   {"left_leg":{"w":11,"h":35},"right_leg":{"w":11,"h":35},"waistband":{"w":26,"h":3},"left_cuff":{"w":7.5,"h":4},"right_cuff":{"w":7.5,"h":4}},
    "M":   {"left_leg":{"w":12,"h":36},"right_leg":{"w":12,"h":36},"waistband":{"w":28,"h":3.5},"left_cuff":{"w":8,"h":4.5},"right_cuff":{"w":8,"h":4.5}},
    "L":   {"left_leg":{"w":13,"h":37},"right_leg":{"w":13,"h":37},"waistband":{"w":30,"h":3.5},"left_cuff":{"w":8.5,"h":4.5},"right_cuff":{"w":8.5,"h":4.5}},
    "XL":  {"left_leg":{"w":14,"h":38},"right_leg":{"w":14,"h":38},"waistband":{"w":32,"h":4},"left_cuff":{"w":9,"h":5},"right_cuff":{"w":9,"h":5}},
    "2XL": {"left_leg":{"w":15,"h":39},"right_leg":{"w":15,"h":39},"waistband":{"w":34,"h":4},"left_cuff":{"w":9.5,"h":5},"right_cuff":{"w":9.5,"h":5}},
    "3XL": {"left_leg":{"w":16,"h":40},"right_leg":{"w":16,"h":40},"waistband":{"w":36,"h":4},"left_cuff":{"w":10,"h":5.5},"right_cuff":{"w":10,"h":5.5}}
  }',
  'mat-polyester-001', 'active'
);

-- 8. Sports Bra (activewear)
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tpl-sportsbra-001', 'sports_bra', 'Athletic Sports Bra', 'activewear',
  '[
    {"panel":"front","label":"Front Body"},
    {"panel":"back","label":"Back Body"},
    {"panel":"left_strap","label":"Left Strap"},
    {"panel":"right_strap","label":"Right Strap"}
  ]',
  '{
    "XS":  {"front":{"w":12,"h":10},"back":{"w":12,"h":10},"left_strap":{"w":2,"h":11},"right_strap":{"w":2,"h":11}},
    "S":   {"front":{"w":13,"h":10.5},"back":{"w":13,"h":10.5},"left_strap":{"w":2,"h":11.5},"right_strap":{"w":2,"h":11.5}},
    "M":   {"front":{"w":14,"h":11},"back":{"w":14,"h":11},"left_strap":{"w":2.5,"h":12},"right_strap":{"w":2.5,"h":12}},
    "L":   {"front":{"w":15,"h":11.5},"back":{"w":15,"h":11.5},"left_strap":{"w":2.5,"h":12},"right_strap":{"w":2.5,"h":12}},
    "XL":  {"front":{"w":16,"h":12},"back":{"w":16,"h":12},"left_strap":{"w":3,"h":12.5},"right_strap":{"w":3,"h":12.5}},
    "2XL": {"front":{"w":17,"h":12.5},"back":{"w":17,"h":12.5},"left_strap":{"w":3,"h":13},"right_strap":{"w":3,"h":13}},
    "3XL": {"front":{"w":18,"h":13},"back":{"w":18,"h":13},"left_strap":{"w":3,"h":13},"right_strap":{"w":3,"h":13}}
  }',
  'mat-polyester-001', 'active'
);

-- 9. Socks (accessories)
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tpl-socks-001', 'socks', 'Athletic Crew Socks', 'accessories',
  '[
    {"panel":"left_sock","label":"Left Sock"},
    {"panel":"right_sock","label":"Right Sock"}
  ]',
  '{
    "XS":  {"left_sock":{"w":5.5,"h":13},"right_sock":{"w":5.5,"h":13}},
    "S":   {"left_sock":{"w":6,"h":13.5},"right_sock":{"w":6,"h":13.5}},
    "M":   {"left_sock":{"w":6.5,"h":14},"right_sock":{"w":6.5,"h":14}},
    "L":   {"left_sock":{"w":7,"h":14.5},"right_sock":{"w":7,"h":14.5}},
    "XL":  {"left_sock":{"w":7.5,"h":15},"right_sock":{"w":7.5,"h":15}},
    "2XL": {"left_sock":{"w":8,"h":15.5},"right_sock":{"w":8,"h":15.5}},
    "3XL": {"left_sock":{"w":8.5,"h":16},"right_sock":{"w":8.5,"h":16}}
  }',
  'mat-polyester-001', 'active'
);

-- 10. Tote Bag (accessories)
INSERT OR IGNORE INTO efos_garment_templates (
  template_id, garment_type, garment_label, category,
  panels_json, size_chart_json, material_id, status
) VALUES (
  'tpl-totebag-001', 'tote_bag', 'Sublimation Tote Bag', 'accessories',
  '[
    {"panel":"front","label":"Front Panel"},
    {"panel":"back","label":"Back Panel"},
    {"panel":"gusset","label":"Gusset"}
  ]',
  '{
    "XS":  {"front":{"w":12,"h":12},"back":{"w":12,"h":12},"gusset":{"w":3,"h":12}},
    "S":   {"front":{"w":13,"h":13},"back":{"w":13,"h":13},"gusset":{"w":3.5,"h":13}},
    "M":   {"front":{"w":15,"h":15},"back":{"w":15,"h":15},"gusset":{"w":4,"h":15}},
    "L":   {"front":{"w":16,"h":16},"back":{"w":16,"h":16},"gusset":{"w":4,"h":16}},
    "XL":  {"front":{"w":18,"h":18},"back":{"w":18,"h":18},"gusset":{"w":5,"h":18}},
    "2XL": {"front":{"w":20,"h":20},"back":{"w":20,"h":20},"gusset":{"w":5,"h":20}},
    "3XL": {"front":{"w":22,"h":22},"back":{"w":22,"h":22},"gusset":{"w":6,"h":22}}
  }',
  'mat-polyester-001', 'active'
);
