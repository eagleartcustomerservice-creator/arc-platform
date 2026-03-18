-- Chain/Network Registry — source of truth for allowed chains + tx hash validation kinds
-- Used by POST /attestation/anchor to validate chain/network + tx_hash format

CREATE TABLE IF NOT EXISTS efos_chain_network_registry (
  id TEXT PRIMARY KEY,
  chain TEXT NOT NULL,
  network TEXT NOT NULL,
  tx_hash_kind TEXT NOT NULL,    -- 'evm' | 'solana' | 'bitcoin'
  is_enabled INTEGER NOT NULL DEFAULT 1,
  explorer_tx_url_template TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(chain, network)
);

CREATE INDEX IF NOT EXISTS idx_chain_network_chain ON efos_chain_network_registry(chain);
CREATE INDEX IF NOT EXISTS idx_chain_network_enabled ON efos_chain_network_registry(is_enabled);
