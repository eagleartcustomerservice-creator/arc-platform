/**
 * EVM Chain Adapter — On-chain Commitment Verification for EVM Chains
 *
 * Supports two anchor modes:
 *
 *   evm.event    — Parse receipt logs for a specific event signature
 *                  emitted by the anchor contract. This is the recommended
 *                  production mode (deterministic, indexer-friendly).
 *
 *   evm.calldata — Parse tx input data for a marker string followed by
 *                  the merkle_root and payload_sha256. Low-friction approach
 *                  for chains without a deployed anchor contract.
 *
 * Requires ethers v6 (already in project dependencies).
 */

import { Interface, JsonRpcProvider, keccak256, toUtf8Bytes } from 'ethers';
import type { ChainAdapter, VerifyContext, VerifyResult } from './chainAdapter.js';

// ── Helpers ──────────────────────────────────────────────────

function strip0x(h: string): string {
  return h.startsWith('0x') ? h.slice(2) : h;
}

function hexEq(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false;
  return strip0x(a).toLowerCase() === strip0x(b).toLowerCase();
}

/** UTF-8 string → hex (no 0x prefix). */
function utf8ToHex(s: string): string {
  return Buffer.from(s, 'utf8').toString('hex');
}

// ── Calldata marker ──────────────────────────────────────────
// After this marker in tx input, expect 64 hex chars (merkle_root) +
// 64 hex chars (payload_sha256).
const CALLDATA_MARKER = 'EFOS_TAIL_ANCHOR_V1';
const CALLDATA_MARKER_HEX = utf8ToHex(CALLDATA_MARKER);

// ── Adapter ──────────────────────────────────────────────────

export class EvmChainAdapter implements ChainAdapter {
  async verifyCommitment(ctx: VerifyContext): Promise<VerifyResult> {
    const provider = new JsonRpcProvider(ctx.rpc_url);

    // ── Fetch tx + receipt ────────────────────────────────
    const tx = await provider.getTransaction(ctx.tx_hash);
    if (!tx) {
      return {
        onchain_ok: false,
        error_code: 'tx_not_found',
        error_message: 'Transaction not found on chain.',
      };
    }

    const receipt = await provider.getTransactionReceipt(ctx.tx_hash);
    if (!receipt) {
      return {
        onchain_ok: false,
        error_code: 'receipt_not_found',
        error_message: 'Receipt not found (tx may still be pending).',
      };
    }

    // ── Calldata mode ─────────────────────────────────────
    if (ctx.anchor_mode === 'evm.calldata') {
      return this._verifyCalldata(tx.data ?? '0x', ctx);
    }

    // ── Event mode ────────────────────────────────────────
    return this._verifyEvent(receipt, ctx);
  }

  // ── Private: calldata parsing ─────────────────────────────

  private _verifyCalldata(
    input: string,
    ctx: VerifyContext,
  ): VerifyResult {
    const rawInput = strip0x(input).toLowerCase();
    const markerIdx = rawInput.indexOf(CALLDATA_MARKER_HEX);

    if (markerIdx < 0) {
      return {
        onchain_ok: false,
        error_code: 'commitment_not_found',
        error_message: `Marker "${CALLDATA_MARKER}" not found in calldata.`,
      };
    }

    // After marker: 64 hex chars root + 64 hex chars payload hash
    const afterMarker = rawInput.slice(markerIdx + CALLDATA_MARKER_HEX.length);
    if (afterMarker.length < 128) {
      return {
        onchain_ok: false,
        error_code: 'commitment_short',
        error_message: 'Calldata does not contain enough bytes after marker.',
      };
    }

    const extracted_merkle_root = afterMarker.slice(0, 64);
    const extracted_payload_sha256 = afterMarker.slice(64, 128);

    const ok =
      hexEq(extracted_merkle_root, ctx.expected_merkle_root) &&
      hexEq(extracted_payload_sha256, ctx.expected_payload_sha256);

    return {
      extracted_merkle_root,
      extracted_payload_sha256,
      onchain_ok: ok,
      error_code: ok ? null : 'commitment_mismatch',
      error_message: ok
        ? null
        : 'Extracted calldata commitment does not match expected.',
    };
  }

  // ── Private: event log parsing ────────────────────────────

  private _verifyEvent(
    receipt: { logs: ReadonlyArray<{ address: string; topics: ReadonlyArray<string>; data: string }> },
    ctx: VerifyContext,
  ): VerifyResult {
    if (!ctx.anchor_contract_address || !ctx.anchor_event_sig) {
      return {
        onchain_ok: false,
        error_code: 'missing_anchor_config',
        error_message:
          'anchor_contract_address and anchor_event_sig required for evm.event mode.',
      };
    }

    const contractAddr = ctx.anchor_contract_address.toLowerCase();
    const iface = new Interface([`event ${ctx.anchor_event_sig}`]);
    const topic0 = keccak256(toUtf8Bytes(ctx.anchor_event_sig));

    // Find matching logs
    const matchingLogs = receipt.logs.filter(
      (l) =>
        l.address?.toLowerCase() === contractAddr &&
        l.topics?.[0]?.toLowerCase() === topic0.toLowerCase(),
    );

    if (matchingLogs.length === 0) {
      return {
        onchain_ok: false,
        error_code: 'event_not_found',
        error_message: 'Expected anchor event not found in receipt logs.',
      };
    }

    // Parse first matching log
    const log = matchingLogs[0];
    let parsed;
    try {
      parsed = iface.parseLog({
        topics: log.topics as string[],
        data: log.data,
      });
    } catch (e: unknown) {
      return {
        onchain_ok: false,
        error_code: 'event_parse_error',
        error_message: `Failed to parse event log: ${e instanceof Error ? e.message : 'unknown'}`,
      };
    }

    if (!parsed || parsed.args.length < 2) {
      return {
        onchain_ok: false,
        error_code: 'event_args_missing',
        error_message: 'Parsed event does not contain expected arguments.',
      };
    }

    // Event signature convention (EfosTailAnchorV1):
    //   TailAnchorBatchCommitted(bytes32 merkleRoot, bytes32 payloadSha256,
    //                            string batchId, address submitter, uint256 timestamp)
    // We extract only the first two indexed args (root + payload hash).
    const extracted_merkle_root = strip0x(String(parsed.args[0]));
    const extracted_payload_sha256 = strip0x(String(parsed.args[1]));

    const ok =
      hexEq(extracted_merkle_root, ctx.expected_merkle_root) &&
      hexEq(extracted_payload_sha256, ctx.expected_payload_sha256);

    return {
      extracted_merkle_root,
      extracted_payload_sha256,
      onchain_ok: ok,
      error_code: ok ? null : 'commitment_mismatch',
      error_message: ok
        ? null
        : 'Extracted event commitment does not match expected.',
    };
  }
}
