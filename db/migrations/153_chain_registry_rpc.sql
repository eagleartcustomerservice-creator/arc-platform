-- Migration 153: Chain Network Registry — rpc_url + anchor_contract_address
-- rpc_url: JSON-RPC endpoint used by the anchor confirm worker for receipt verification
-- anchor_contract_address: optional — filters Commitment(bytes32) logs to this contract

ALTER TABLE efos_chain_network_registry ADD COLUMN rpc_url TEXT DEFAULT NULL;
ALTER TABLE efos_chain_network_registry ADD COLUMN anchor_contract_address TEXT DEFAULT NULL;
