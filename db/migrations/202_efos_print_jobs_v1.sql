-- ─────────────────────────────────────────────────────────────────────────────
-- 201  Print Jobs v1 — Sealed TransformSpec v1 + Print Job Creation Fields
--
--      Adds two groups of columns:
--
--      efos_transform_specs (existing, created in migration 198):
--        transform_spec_v1_json     — canonical JSON of the full v1 document
--                                     (policy_ref + color + screening + engine)
--        transform_spec_v1_sha256   — sha256(v1_json); dedup key for print jobs
--        policy_sha256              — policy_hash snapshot at creation time
--        source_profile_key         — "srgb"|"adobe_rgb_1998"|"embedded:<sha>"
--        use_case                   — "fine_art_repro"|"proofing"
--        engine_rip                 — RIP engine identifier e.g. "efos_rip"
--        engine_rip_version         — RIP version string e.g. "0.1.0"
--
--      efos_print_jobs (existing, created in migration 117):
--        title                      — human-readable job label
--        input_asset_id             — source asset identifier
--        printer_family             — output device family
--        media_sku                  — media stock identifier
--        mode_key                   — print mode key (dpi + direction)
--        dest_icc_profile_id        — destination ICC profile_id
--        transform_spec_v1_sha256   — links job ↔ sealed TransformSpec v1
--
-- ─────────────────────────────────────────────────────────────────────────────

-- ── efos_transform_specs additions ──────────────────────────────────────────

ALTER TABLE efos_transform_specs ADD COLUMN transform_spec_v1_json     TEXT;
ALTER TABLE efos_transform_specs ADD COLUMN transform_spec_v1_sha256   TEXT;
ALTER TABLE efos_transform_specs ADD COLUMN policy_sha256              TEXT;
ALTER TABLE efos_transform_specs ADD COLUMN source_profile_key         TEXT;
ALTER TABLE efos_transform_specs ADD COLUMN use_case                   TEXT;
ALTER TABLE efos_transform_specs ADD COLUMN engine_rip                 TEXT;
ALTER TABLE efos_transform_specs ADD COLUMN engine_rip_version         TEXT;

-- Unique index — one row per v1 canonical document
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_ts_v1_sha
  ON efos_transform_specs(transform_spec_v1_sha256)
  WHERE transform_spec_v1_sha256 IS NOT NULL;

-- ── efos_print_jobs additions ────────────────────────────────────────────────

ALTER TABLE efos_print_jobs ADD COLUMN title                    TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN input_asset_id           TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN printer_family           TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN media_sku                TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN mode_key                 TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN dest_icc_profile_id      TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN transform_spec_v1_sha256 TEXT;

CREATE INDEX IF NOT EXISTS idx_efos_pj_v1_ts
  ON efos_print_jobs(transform_spec_v1_sha256);

CREATE INDEX IF NOT EXISTS idx_efos_pj_printer
  ON efos_print_jobs(printer_family, media_sku);
