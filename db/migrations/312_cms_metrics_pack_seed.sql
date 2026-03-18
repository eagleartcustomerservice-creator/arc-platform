-- 312_cms_metrics_pack_seed.sql
-- Seeds the default "Fine-Art Strict v1" metrics pack in active state.
-- Thresholds match migration 311 column defaults.
-- pack_hash computed via json-canonicalize → SHA-256 of sorted thresholds.

INSERT OR IGNORE INTO cms_metrics_packs (
  id, name, description, status,
  de00_mean_max, de00_p95_max, de00_max_max,
  neutral_mean_max, neutral_max_max,
  trc_rmse_max, trc_max_deviation,
  pack_hash,
  created_by, created_at, updated_at
) VALUES (
  'cmp_fineart_strict_v1',
  'Fine-Art Strict v1',
  'Default fine-art reproduction thresholds for ΔE2000, neutrality, and TRC conformance.',
  'active',
  1.5, 3.0, 5.0,
  1.0, 2.0,
  2.0, 4.0,
  '0ef52388e28ad45edf5468300cb1d022c97f8b2dbc003d19ac4a4851ec112f88',
  'system:migration',
  datetime('now'),
  datetime('now')
);
