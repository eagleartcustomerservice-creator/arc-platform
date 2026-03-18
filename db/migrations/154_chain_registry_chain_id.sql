-- Migration 154: Chain Network Registry — chain_id (EVM integer) + fee_policy_json
-- chain_id: required for EIP-155 transaction signing; must be set before using EFOS-managed signer
-- fee_policy_json: optional JSON object overriding default gas fee policy per chain

ALTER TABLE efos_chain_network_registry ADD COLUMN chain_id INTEGER DEFAULT NULL;
ALTER TABLE efos_chain_network_registry ADD COLUMN fee_policy_json TEXT DEFAULT NULL;

-- Seed known EVM chain IDs for the seeded rows from migration 130
UPDATE efos_chain_network_registry SET chain_id = 137    WHERE chain = 'polygon'  AND network = 'mainnet';
UPDATE efos_chain_network_registry SET chain_id = 80002  WHERE chain = 'polygon'  AND network = 'amoy';
UPDATE efos_chain_network_registry SET chain_id = 1      WHERE chain = 'ethereum' AND network = 'mainnet';
UPDATE efos_chain_network_registry SET chain_id = 11155111 WHERE chain = 'ethereum' AND network = 'sepolia';
