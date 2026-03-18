/**
 * Chain Adapter — Pluggable On-chain Verification Interface
 *
 * Abstracts the chain-specific logic for extracting commitments from
 * on-chain transactions. Today: EVM (ethers.js). Future: Solana, Bitcoin.
 *
 * Each adapter receives a VerifyContext and returns a VerifyResult that
 * reports whether the extracted on-chain commitment matches the expected
 * Merkle root and payload hash.
 */

// ── Context passed to the adapter ────────────────────────────

export interface VerifyContext {
  chain_id: string;
  network: string;
  rpc_url: string;
  tx_hash: string;

  anchor_mode: 'evm.event' | 'evm.calldata';
  anchor_contract_address?: string | null;
  anchor_event_sig?: string | null;

  expected_merkle_root: string;       // hex (no 0x prefix)
  expected_payload_sha256: string;    // hex (no 0x prefix)
  batch_id: string;
}

// ── Result returned by the adapter ───────────────────────────

export interface VerifyResult {
  extracted_merkle_root?: string | null;
  extracted_payload_sha256?: string | null;
  onchain_ok: boolean;
  error_code?: string | null;
  error_message?: string | null;
}

// ── Adapter interface ────────────────────────────────────────

export interface ChainAdapter {
  verifyCommitment(ctx: VerifyContext): Promise<VerifyResult>;
}
