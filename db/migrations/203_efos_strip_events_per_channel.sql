-- ─────────────────────────────────────────────────────────────────────────────
-- 203  Strip Events — Per-Channel Checksum Columns
--
--      Adds forensic per-channel checksum fields to efos_strip_events so
--      that the strip-level audit log captures:
--
--        • Per-channel u8 plane checksums (one sha256 per ink channel)
--        • Per-channel packed plane checksums (1bpp binary channels)
--        • Packed format tag and row stride (for bitstream reconstruction)
--
--      These columns are optional (NULL for non-dither stages / pre-v2
--      strip events) and enable:
--
--        • Bitstream replay verification: re-screen → compare sha256
--        • Cross-format verification: unpack(packed) → compare u8 sha
--        • Tamper detection at the channel-plane level
--
-- ─────────────────────────────────────────────────────────────────────────────

-- Per-channel u8 screened plane checksums
-- JSON object: { "C": "abc123...", "M": "def456...", "K": "..." }
ALTER TABLE efos_strip_events ADD COLUMN channel_u8_sha256_json TEXT NULL;

-- Per-channel packed plane checksums (binary channels only; null if not packed)
-- JSON object: { "K": "xyz..." }  — sparse, only keys that were packed
ALTER TABLE efos_strip_events ADD COLUMN channel_packed_sha256_json TEXT NULL;

-- Packed format tag ('1bpp', or future '2bpp'/'4bpp'); NULL if not packed
ALTER TABLE efos_strip_events ADD COLUMN packed_format TEXT NULL;

-- Packed row stride in bytes: ceil(strip_w_px / 8) for 1bpp
-- NULL if not packed; used for forensic bitstream decode without context
ALTER TABLE efos_strip_events ADD COLUMN packed_row_bytes INTEGER NULL;

-- ── Indexes ──────────────────────────────────────────────────────────────────

-- Allow scanning strip events that have per-channel checksums
-- (useful for forensic verification queries)
CREATE INDEX IF NOT EXISTS idx_strip_events_has_channel_checksums
  ON efos_strip_events(job_id, strip_index)
  WHERE channel_u8_sha256_json IS NOT NULL;
