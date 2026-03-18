/**
 * EFOS TX-Hash Format Validation — chain-aware, kind-based
 *
 * Validates transaction hash formats against the tx_hash_kind stored in the
 * chain/network registry. Runs before the immutability gate so invalid
 * values never reach the anchor record.
 *
 * Supported kinds:
 *   evm     → 0x + 64 hex chars (Ethereum, Polygon, Arbitrum, etc.)
 *   solana  → base58 string, 43–88 chars
 *   bitcoin → 64 hex chars (no 0x prefix)
 */

// ── Types ───────────────────────────────────────────────────────────────

export type TxHashKind = 'evm' | 'solana' | 'bitcoin';

export type TxHashValidationResult =
  | { ok: true }
  | { ok: false; code: string; message: string; details: Record<string, unknown> };

// ── Regexes ─────────────────────────────────────────────────────────────

const EVM_TX_HASH_RE = /^0x[0-9a-fA-F]{64}$/;
const BITCOIN_TXID_RE = /^[0-9a-fA-F]{64}$/;
const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]+$/;

// ── Validators ──────────────────────────────────────────────────────────

function isEvmTxHash(tx: string): boolean {
  return EVM_TX_HASH_RE.test(tx);
}

function isBitcoinTxid(tx: string): boolean {
  return BITCOIN_TXID_RE.test(tx);
}

function isSolanaSignature(tx: string): boolean {
  return BASE58_RE.test(tx) && tx.length >= 43 && tx.length <= 88;
}

// ── Public API ──────────────────────────────────────────────────────────

/**
 * Validate a tx_hash against a known kind from the chain/network registry.
 */
export function validateTxHashByKind(args: {
  kind: TxHashKind;
  tx_hash: string;
}): TxHashValidationResult {
  const tx = args.tx_hash.trim();

  if (!tx) {
    return {
      ok: false,
      code: 'validation.tx_hash_required',
      message: 'tx_hash is required.',
      details: { field: 'chain_tx_hash' },
    };
  }

  if (args.kind === 'evm') {
    if (!isEvmTxHash(tx)) {
      return {
        ok: false,
        code: 'validation.tx_hash_invalid',
        message: 'Invalid EVM tx hash. Expected 0x + 64 hex chars.',
        details: { expected: '0x[0-9a-f]{64}', got_prefix: tx.slice(0, 10) },
      };
    }
    return { ok: true };
  }

  if (args.kind === 'solana') {
    if (!isSolanaSignature(tx)) {
      return {
        ok: false,
        code: 'validation.tx_hash_invalid',
        message: 'Invalid Solana signature. Expected base58 string (length 43–88).',
        details: { expected: 'base58 (43..88 chars)', got_len: tx.length },
      };
    }
    return { ok: true };
  }

  if (args.kind === 'bitcoin') {
    if (!isBitcoinTxid(tx)) {
      return {
        ok: false,
        code: 'validation.tx_hash_invalid',
        message: 'Invalid Bitcoin txid. Expected 64 hex chars (no 0x prefix).',
        details: { expected: '[0-9a-f]{64}', got_prefix: tx.slice(0, 10) },
      };
    }
    return { ok: true };
  }

  return {
    ok: false,
    code: 'validation.tx_hash_kind_unknown',
    message: `Unknown tx hash kind: ${args.kind}`,
    details: { kind: args.kind },
  };
}
