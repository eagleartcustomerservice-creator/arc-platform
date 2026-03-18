-- Migration 156: EFOS Nonces — DB-first nonce ledger per chain + from_address
-- Prevents double-nonce on concurrent submits; uses better-sqlite3 transaction for atomic reserve.
-- next_nonce = the next nonce to USE (i.e. last used + 1)

CREATE TABLE IF NOT EXISTS efos_nonces (
  chain_key    TEXT NOT NULL,
  from_address TEXT NOT NULL,
  next_nonce   INTEGER NOT NULL,
  updated_at   TEXT NOT NULL,
  PRIMARY KEY (chain_key, from_address)
);
