-- ─────────────────────────────────────────────────────────────────
-- 171  Tail Anchor Batches — Periodic Merkle commitment of
--      attestation event-chain tail hashes to on-chain.
--
-- One batch per anchor window commits N attestation tails via a
-- single Merkle root, giving batch cost efficiency + tamper-evidence.
-- ─────────────────────────────────────────────────────────────────

-- ── Batch records ────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_tail_anchor_batches (
  batch_id           TEXT PRIMARY KEY,

  chain_id           TEXT NOT NULL,        -- chain registry key (e.g. "polygon")
  network            TEXT NOT NULL,        -- "mainnet" | "sepolia" etc.

  cadence            TEXT NOT NULL,        -- "hourly" | "daily" | "manual"
  window_start_at    TEXT NOT NULL,        -- ISO 8601
  window_end_at      TEXT NOT NULL,        -- ISO 8601

  leaf_count         INTEGER NOT NULL,
  merkle_root        TEXT NOT NULL,        -- hex sha256 merkle root

  payload_json       TEXT NOT NULL,        -- canonical batch intent payload
  payload_sha256     TEXT NOT NULL,        -- sha256(payload_json)

  status             TEXT NOT NULL         -- "created" | "submitted" | "confirmed" | "failed"
    CHECK (status IN ('created', 'submitted', 'confirmed', 'failed')),

  tx_hash            TEXT,                 -- chain tx hash (set on submit)
  submitted_at       TEXT,
  confirmed_at       TEXT,

  created_at         TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tail_anchor_batches_created
  ON efos_tail_anchor_batches(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tail_anchor_batches_status
  ON efos_tail_anchor_batches(status);

-- ── Batch leaves (one per attestation per batch) ─────────────────

CREATE TABLE IF NOT EXISTS efos_tail_anchor_leaves (
  batch_id           TEXT NOT NULL,
  leaf_index         INTEGER NOT NULL,

  attestation_id     TEXT NOT NULL,
  tail_event_hash    TEXT NOT NULL,        -- last event_hash from the attestation's chain
  event_count        INTEGER NOT NULL,
  last_event_at      TEXT NOT NULL,

  leaf_hash          TEXT NOT NULL,        -- sha256(attestation_id:tail_event_hash:event_count)

  PRIMARY KEY (batch_id, leaf_index)
);

CREATE INDEX IF NOT EXISTS idx_tail_anchor_leaves_att
  ON efos_tail_anchor_leaves(attestation_id);

CREATE INDEX IF NOT EXISTS idx_tail_anchor_leaves_batch
  ON efos_tail_anchor_leaves(batch_id);

-- ── Track last anchored tail per attestation ─────────────────────

ALTER TABLE efos_anchor_attestations
  ADD COLUMN last_tail_anchored_hash TEXT;

ALTER TABLE efos_anchor_attestations
  ADD COLUMN last_tail_anchored_at TEXT;
