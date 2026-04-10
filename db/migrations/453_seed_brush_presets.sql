-- db/migrations/453_seed_brush_presets.sql
INSERT OR IGNORE INTO cma_brush_presets
  (preset_id, name, category, tip_shape, grain_asset_id, params, is_builtin, owner_person_id, created_at)
VALUES
  ('bp_pencil_hard',     'Hard Pencil',      'pencils',     'circle',  'ta_grain_rough_paper',
   '{"size":8,"opacity":85,"hardness":90,"flow":70,"tipAspect":0.7,"tipAngle":25,"scatter":0,"spacing":0.15,"angleJitter":5,"grainScale":1.0,"grainDepth":0.4}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_pencil_soft',     'Soft Pencil',      'pencils',     'circle',  'ta_grain_rough_paper',
   '{"size":14,"opacity":60,"hardness":60,"flow":55,"tipAspect":0.8,"tipAngle":0,"scatter":1,"spacing":0.15,"angleJitter":10,"grainScale":1.2,"grainDepth":0.3}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_inking_round',    'Round Ink',        'inking',      'circle',  NULL,
   '{"size":4,"opacity":100,"hardness":100,"flow":100,"tipAspect":1.0,"tipAngle":0,"scatter":0,"spacing":0.1,"angleJitter":0,"grainScale":1.0,"grainDepth":0}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_inking_flat',     'Flat Calligraphy', 'inking',      'ellipse', NULL,
   '{"size":12,"opacity":100,"hardness":95,"flow":100,"tipAspect":0.3,"tipAngle":45,"scatter":0,"spacing":0.1,"angleJitter":0,"grainScale":1.0,"grainDepth":0}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_painting_round',  'Soft Round',       'painting',    'circle',  NULL,
   '{"size":30,"opacity":80,"hardness":30,"flow":60,"tipAspect":1.0,"tipAngle":0,"scatter":2,"spacing":0.25,"angleJitter":0,"grainScale":1.0,"grainDepth":0}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_painting_bristle','Bristle Flat',     'painting',    'ellipse', 'ta_grain_canvas_coarse',
   '{"size":40,"opacity":70,"hardness":50,"flow":50,"tipAspect":0.4,"tipAngle":0,"scatter":3,"spacing":0.2,"angleJitter":5,"grainScale":1.5,"grainDepth":0.5}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_airbrush_soft',   'Soft Airbrush',    'airbrushing', 'circle',  NULL,
   '{"size":80,"opacity":40,"hardness":0,"flow":30,"tipAspect":1.0,"tipAngle":0,"scatter":0,"spacing":0.3,"angleJitter":0,"grainScale":1.0,"grainDepth":0}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bp_texture_canvas',  'Canvas Smear',     'textures',    'ellipse', 'ta_grain_canvas_coarse',
   '{"size":50,"opacity":60,"hardness":20,"flow":40,"tipAspect":0.6,"tipAngle":15,"scatter":5,"spacing":0.35,"angleJitter":20,"grainScale":2.0,"grainDepth":0.8}',
   1, NULL, strftime('%Y-%m-%dT%H:%M:%fZ','now'));
