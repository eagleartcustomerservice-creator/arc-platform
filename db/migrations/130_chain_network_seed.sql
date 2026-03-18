-- Seed chain/network registry with supported chains
-- bitcoin disabled by default (is_enabled=0) until actively supported

INSERT OR IGNORE INTO efos_chain_network_registry
(id, chain, network, tx_hash_kind, is_enabled, explorer_tx_url_template, created_at, updated_at)
VALUES
('cn_polygon_mainnet',  'polygon',  'mainnet',  'evm',     1, 'https://polygonscan.com/tx/{tx}',       datetime('now'), datetime('now')),
('cn_polygon_amoy',     'polygon',  'amoy',     'evm',     1, 'https://amoy.polygonscan.com/tx/{tx}',  datetime('now'), datetime('now')),
('cn_eth_mainnet',      'ethereum', 'mainnet',  'evm',     1, 'https://etherscan.io/tx/{tx}',          datetime('now'), datetime('now')),
('cn_eth_sepolia',      'ethereum', 'sepolia',  'evm',     1, 'https://sepolia.etherscan.io/tx/{tx}',  datetime('now'), datetime('now')),
('cn_sol_mainnet',      'solana',   'mainnet',  'solana',  1, 'https://solscan.io/tx/{tx}',            datetime('now'), datetime('now')),
('cn_btc_mainnet',      'bitcoin',  'mainnet',  'bitcoin', 0, 'https://mempool.space/tx/{tx}',         datetime('now'), datetime('now'));
