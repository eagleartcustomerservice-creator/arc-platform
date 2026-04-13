-- db/migrations/452_seed_grain_textures.sql
INSERT OR IGNORE INTO cma_texture_assets (asset_id, name, category, file_path, is_builtin, owner_person_id, created_at)
VALUES
  ('ta_grain_rough_paper',    'Rough Paper',    'paper',  'builtin/textures/grain_rough_paper.png',    1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('ta_grain_canvas_coarse',  'Coarse Canvas',  'canvas', 'builtin/textures/grain_canvas_coarse.png',  1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('ta_grain_linen',          'Linen',          'fabric', 'builtin/textures/grain_linen.png',           1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('ta_grain_aged_parchment', 'Aged Parchment', 'aged',   'builtin/textures/grain_aged_parchment.png', 1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('ta_grain_stone_cold',     'Cold Stone',     'stone',  'builtin/textures/grain_stone_cold.png',     1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('ta_grain_noise',          'Fine Noise',     'grain',  'builtin/textures/grain_noise.png',           1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now'));
