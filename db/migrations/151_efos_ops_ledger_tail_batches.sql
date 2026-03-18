-- Migration 151: EFOS Ops Ledger Tail Batches + Anchor Jobs
--
-- Tail batches: Merkle roots over windows of ops-ledger events.
-- Anchor jobs:  on-chain commitment records (calldata + tx lifecycle).

CREATE TABLE IF NOT EXISTS efos_ops_ledger_tail_batches (
  id                  TEXT PRIMARY KEY,         -- olb_<uuid>
  head_event_id       TEXT NOT NULL,            -- first event id in window
  tail_event_id       TEXT NOT NULL,            -- last event id in window
  event_count         INTEGER NOT NULL,

  merkle_root_sha256  TEXT NOT NULL,
  merkle_contract     TEXT NOT NULL DEFAULT 'EFOS-MERKLE-V1',
  created_at          TEXT NOT NULL,

  anchor_job_id       TEXT DEFAULT NULL         -- aj_<uuid> (back-filled)
);

CREATE INDEX IF NOT EXISTS idx_olb_time
  ON efos_ops_ledger_tail_batches(created_at DESC);

-- ──────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_anchor_jobs (
  id                  TEXT PRIMARY KEY,         -- aj_<uuid>
  kind                TEXT NOT NULL,            -- 'ops_ledger_tail'
  chain_key           TEXT NOT NULL,            -- 'chain:network' e.g. 'ethereum:mainnet'
  commitment_sha256   TEXT NOT NULL,            -- merkle_root_sha256
  calldata_hex        TEXT NOT NULL,            -- 0x{merkle_root_sha256} (32-byte commitment)
  status              TEXT NOT NULL             -- 'prepared'|'submitted'|'confirmed'|'failed'
                      CHECK(status IN ('prepared','submitted','confirmed','failed')),
  tx_hash             TEXT DEFAULT NULL,
  created_at          TEXT NOT NULL,
  submitted_at        TEXT DEFAULT NULL,
  confirmed_at        TEXT DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_aj_status
  ON efos_anchor_jobs(status, created_at DESC);
