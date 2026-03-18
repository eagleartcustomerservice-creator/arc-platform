-- Migration 155: EFOS Signers — per-chain signer configuration
-- signer_type: 'local_eoa' | 'remote_signer' | 'safe_proposal'
-- config_json: type-specific config (never stores raw private keys; use key_env_var references)
-- One active signer per chain_key is selected at submit time (LIMIT 1 WHERE status='active')

CREATE TABLE IF NOT EXISTS efos_signers (
  id          TEXT PRIMARY KEY,          -- sgn_<uuid>
  signer_type TEXT NOT NULL,             -- 'local_eoa' | 'remote_signer' | 'safe_proposal'
  label       TEXT NOT NULL,
  chain_key   TEXT NOT NULL,             -- e.g. 'polygon:mainnet'
  from_address TEXT DEFAULT NULL,        -- 0x-prefixed EOA address (cached; derived at runtime for local_eoa)
  config_json TEXT NOT NULL DEFAULT '{}', -- signer-type-specific config (NO raw private keys)
  status      TEXT NOT NULL DEFAULT 'active',  -- 'active' | 'disabled'
  created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_efos_signers_chain
  ON efos_signers(chain_key, status);
