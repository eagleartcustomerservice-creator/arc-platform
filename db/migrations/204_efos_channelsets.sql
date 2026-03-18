-- ─────────────────────────────────────────────────────────────────────────────
-- 204  ChannelSet Registry
--
--      Creates the efos_channelsets table — the canonical registry for
--      printer-family ink channel line-ups.
--
--      A ChannelSet is an immutable, versioned spec that fixes:
--        • The ordered ink channel list (canonical index = RIP channel_index)
--        • Per-channel quantization/screening policy defaults
--        • Black mode rules (dual_channel | switchable)
--
--      The sha256 of the canonical JSON is the immutability anchor.
--      Jobs pin a channelset_sha256; any mutation creates a new row.
--
--      Also extends efos_print_jobs with channelset linkage columns so
--      every job carries its device-space plane contract hash.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_channelsets (
  -- Identity
  channelset_id    TEXT PRIMARY KEY,       -- "cs_<uuid>"
  status           TEXT NOT NULL           -- "active" | "archived"
                   CHECK (status IN ('active','archived')),

  -- Human-readable metadata
  name             TEXT NOT NULL,          -- "Epson P9570 PRO12"
  printer_family   TEXT NOT NULL,          -- "epson_p9570"
  ink_set          TEXT NOT NULL,          -- "ultrachrome_pro12"

  -- Immutable canonical JSON + its sha256
  channelset_json  TEXT NOT NULL,          -- full ChannelSetV1 JSON
  channelset_sha256 TEXT NOT NULL UNIQUE,  -- sha256(canonical JSON)

  -- Audit
  created_at       TEXT NOT NULL,
  updated_at       TEXT NOT NULL
);

-- Lookup by family / status (most common query pattern)
CREATE INDEX IF NOT EXISTS idx_channelsets_family
  ON efos_channelsets(printer_family, status, updated_at DESC);

-- ── Extend efos_print_jobs ────────────────────────────────────────────────────
--
--   channelset_id     → FK to efos_channelsets (for joins)
--   channelset_sha256 → immutability anchor (verified at job-create time;
--                       stored redundantly so the job row is self-contained
--                       even if the channelset row is archived/deleted)
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE efos_print_jobs ADD COLUMN channelset_id     TEXT NULL;
ALTER TABLE efos_print_jobs ADD COLUMN channelset_sha256 TEXT NULL;

-- Index: find all jobs for a given channelset
CREATE INDEX IF NOT EXISTS idx_print_jobs_channelset
  ON efos_print_jobs(channelset_id)
  WHERE channelset_id IS NOT NULL;
