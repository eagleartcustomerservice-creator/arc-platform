import { ethers } from 'ethers';
import { renderExplorerTxUrl } from '../../lib/explorer.js';

// keccak256("Commitment(bytes32)") — topic0 for the on-chain Commitment event.
// Computed via ethers.id('Commitment(bytes32)').
const COMMITMENT_EVENT_TOPIC = ethers.id('Commitment(bytes32)');

export interface VerifyAnchorResult {
  ok: boolean;
  reason?: string;
  observed_commitment_sha256?: string;
  explorer_href?: string;
}

export interface VerifyAnchorArgs {
  /** e.g. "polygon:mainnet" or "ethereum:sepolia" */
  chain_key: string;
  /** 0x-prefixed 32-byte hex tx hash */
  tx_hash: string;
  /** 64-char hex SHA-256 (without 0x) — the commitment stored on the anchor job */
  expected_commitment_sha256: string;
}

/**
 * Verify an anchor job commitment against the actual on-chain transaction receipt.
 *
 * Process:
 *  1. Look up the chain's rpc_url + explorer template from efos_chain_network_registry
 *  2. Fetch the transaction receipt via JSON-RPC
 *  3. Assert receipt.status === 1 (success)
 *  4. Find a Commitment(bytes32) log (optionally filtered to anchor_contract_address)
 *  5. Compare the observed bytes32 commitment to expected_commitment_sha256
 *
 * Returns ok=true only when all five checks pass.
 * Transient errors (rpc timeout, receipt_not_found) return ok=false without a fail-reason
 * that the worker would use to mark the job as permanently failed.
 */
export async function verifyAnchorJobOnchain(
  db: any,
  args: VerifyAnchorArgs
): Promise<VerifyAnchorResult> {
  const { chain_key, tx_hash, expected_commitment_sha256 } = args;

  // Parse chain_key → chain + network
  const sep = chain_key.indexOf(':');
  if (sep === -1) {
    return { ok: false, reason: 'invalid_chain_key' };
  }
  const chain = chain_key.slice(0, sep);
  const network = chain_key.slice(sep + 1);

  // Look up registry row
  const row = db
    .prepare(
      `SELECT rpc_url, explorer_tx_url_template, anchor_contract_address, tx_hash_kind
       FROM efos_chain_network_registry
       WHERE chain = ? AND network = ? AND is_enabled = 1`
    )
    .get(chain, network) as
    | {
        rpc_url: string | null;
        explorer_tx_url_template: string | null;
        anchor_contract_address: string | null;
        tx_hash_kind: string;
      }
    | undefined;

  if (!row) {
    return { ok: false, reason: 'chain_not_registered' };
  }

  // Build explorer href from chain registry template
  const explorerHref = row.explorer_tx_url_template
    ? renderExplorerTxUrl(row.explorer_tx_url_template, tx_hash)
    : undefined;

  if (!row.rpc_url) {
    return { ok: false, reason: 'rpc_not_configured', explorer_href: explorerHref };
  }

  // Only EVM chains support receipt + event-log verification
  if (row.tx_hash_kind !== 'evm') {
    return { ok: false, reason: 'non_evm_chain_unsupported', explorer_href: explorerHref };
  }

  // Fetch receipt
  let receipt: ethers.TransactionReceipt | null;
  try {
    const provider = new ethers.JsonRpcProvider(row.rpc_url);
    receipt = await provider.getTransactionReceipt(tx_hash);
  } catch (err: any) {
    return { ok: false, reason: 'rpc_fetch_error', explorer_href: explorerHref };
  }

  if (!receipt) {
    // Not yet mined — transient, don't fail the job
    return { ok: false, reason: 'receipt_not_found', explorer_href: explorerHref };
  }

  if (receipt.status !== 1) {
    return { ok: false, reason: 'tx_failed', explorer_href: explorerHref };
  }

  // Find Commitment(bytes32) log, optionally filtered to anchor_contract_address
  const relevantLogs = receipt.logs.filter((log) => {
    const topicMatch =
      (log.topics[0] ?? '').toLowerCase() === COMMITMENT_EVENT_TOPIC.toLowerCase();
    if (!topicMatch) return false;
    if (row.anchor_contract_address) {
      return log.address.toLowerCase() === row.anchor_contract_address.toLowerCase();
    }
    return true;
  });

  if (relevantLogs.length === 0) {
    return { ok: false, reason: 'commitment_event_not_found', explorer_href: explorerHref };
  }

  // Extract bytes32 value: indexed arg → topics[1]; non-indexed → data
  const log = relevantLogs[0];
  const rawValue: string = log.topics[1] ?? log.data ?? '';
  // rawValue is 0x-prefixed 32-byte (or 0-padded to 32-byte) hex string
  const stripped = rawValue.startsWith('0x') ? rawValue.slice(2) : rawValue;
  // bytes32 is 64 hex chars; strip leading zero-padding if present (padded to 32 bytes means 64 chars exact)
  const observedNorm = stripped.slice(-64).toLowerCase();

  if (observedNorm !== expected_commitment_sha256.toLowerCase()) {
    return {
      ok: false,
      reason: 'commitment_mismatch',
      observed_commitment_sha256: observedNorm,
      explorer_href: explorerHref,
    };
  }

  return {
    ok: true,
    observed_commitment_sha256: expected_commitment_sha256,
    explorer_href: explorerHref,
  };
}
