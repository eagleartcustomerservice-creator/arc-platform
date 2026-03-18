-- Global Ops Ledger: hash-chained append-only event log for ops provenance.
--
-- Process: incident raised → OpsLedgerEvent appended → event_hash links to prev
-- Verify endpoint recomputes chain from genesis → head to detect drift.

-- 1. Ledger head pointer (single row, always row 1)
CREATE TABLE IF NOT EXISTS efos_ops_ledger_head (
  head_id    INTEGER PRIMARY KEY CHECK (head_id = 1),
  head_seq        INTEGER NOT NULL,
  head_event_hash TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL
);

-- Initialize genesis head (seq=0, hash="GENESIS")
INSERT OR IGNORE INTO efos_ops_ledger_head (head_id, head_seq, head_event_hash, updated_at)
VALUES (1, 0, 'GENESIS', strftime('%Y-%m-%dT%H:%M:%fZ','now'));

-- 2. Ledger events (append-only hash chain)
CREATE TABLE IF NOT EXISTS efos_global_chain_events (
  seq              INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id         TEXT    NOT NULL UNIQUE,
  kind             TEXT    NOT NULL,
  ref_type         TEXT    NOT NULL,
  ref_id           TEXT    NOT NULL,

  prev_event_hash  TEXT    NOT NULL,
  event_json       TEXT    NOT NULL,
  event_hash       TEXT    NOT NULL,

  created_at       TEXT    NOT NULL
);

-- Idempotency: one event per (ref_type, ref_id, kind)
CREATE UNIQUE INDEX IF NOT EXISTS uq_ops_ledger_ref
ON efos_global_chain_events(ref_type, ref_id, kind);

CREATE INDEX IF NOT EXISTS idx_ops_ledger_hash
ON efos_global_chain_events(event_hash);

CREATE INDEX IF NOT EXISTS idx_ops_ledger_created
ON efos_global_chain_events(created_at DESC);
