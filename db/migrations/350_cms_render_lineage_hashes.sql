-- ─────────────────────────────────────────────────────────────────────────────
-- 350  CMS Render Lineage Hashes
--
-- Purpose:
--   Add lineage columns to cms_renders so every render row records:
--   - input_object_key / input_fingerprint  (what went in)
--   - recipe_hash                           (what ops were applied)
--   - kernel_hash                           (what engine config produced it)
--   - output_profile_ref / encoder_spec     (ICC + encoder knobs)
--
--   Together with the existing render_fingerprint_sha256 and out_sha256,
--   these columns enable deterministic drift detection:
--     same lineage + different output → critical incident
--     different lineage               → expected change
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE cms_renders ADD COLUMN input_object_key    TEXT;
ALTER TABLE cms_renders ADD COLUMN input_fingerprint   TEXT;
ALTER TABLE cms_renders ADD COLUMN recipe_hash         TEXT;
ALTER TABLE cms_renders ADD COLUMN kernel_hash         TEXT;
ALTER TABLE cms_renders ADD COLUMN output_profile_ref  TEXT;
ALTER TABLE cms_renders ADD COLUMN encoder_spec        TEXT;

CREATE INDEX IF NOT EXISTS idx_cms_renders_input_object_key
  ON cms_renders(input_object_key);

CREATE INDEX IF NOT EXISTS idx_cms_renders_recipe_hash
  ON cms_renders(recipe_hash);

CREATE INDEX IF NOT EXISTS idx_cms_renders_kernel_hash
  ON cms_renders(kernel_hash);
