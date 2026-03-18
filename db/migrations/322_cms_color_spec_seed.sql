-- 322_cms_color_spec_seed.sql
-- Seeds the default "CCS Print D50 Lab v1" color spec in active state.
-- spec_hash computed via json-canonicalize → SHA-256 of
--   {illuminant:"D50",intent:"print",observer:"2deg",target_profile_ref:null,working_space:"lab_d50"}

INSERT OR IGNORE INTO cms_color_specs (
  id, name, version, status,
  working_space, illuminant, observer, intent, target_profile_ref,
  spec_hash,
  created_by, created_at, updated_at
) VALUES (
  'csp_print_d50_lab_v1',
  'CCS Print D50 Lab',
  1,
  'active',
  'lab_d50', 'D50', '2deg', 'print', NULL,
  'f9dfaadc0b58dfad19b7dca079cf607a40422ab887613d10cc46a8a47bb6dba6',
  'system:migration',
  datetime('now'),
  datetime('now')
);
