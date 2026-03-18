-- Migration 405: EFOS EPCV — Print Watermark Registry
-- Cryptographic watermark embedding metadata for sublimation prints.

CREATE TABLE IF NOT EXISTS efos_print_watermarks (
  watermark_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  sublimation_job_id   TEXT NOT NULL
    REFERENCES efos_sublimation_jobs(sublimation_job_id),
  watermark_hash       TEXT NOT NULL,
  artwork_id           TEXT NOT NULL,
  edition_number       INTEGER NOT NULL,
  owner_id             TEXT,
  rip_version          TEXT NOT NULL,
  embedded_at          TEXT NOT NULL,
  verified_at          TEXT,
  verification_count   INTEGER NOT NULL DEFAULT 0,
  status               TEXT NOT NULL DEFAULT 'embedded'
    CHECK(status IN ('embedded','verified','tampered','revoked')),
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_efos_watermarks_job
  ON efos_print_watermarks(sublimation_job_id);
CREATE INDEX IF NOT EXISTS idx_efos_watermarks_hash
  ON efos_print_watermarks(watermark_hash);
CREATE INDEX IF NOT EXISTS idx_efos_watermarks_artwork
  ON efos_print_watermarks(artwork_id);
