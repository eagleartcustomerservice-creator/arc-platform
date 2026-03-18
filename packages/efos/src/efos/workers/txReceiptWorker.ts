/**
 * Tx Receipt Worker — polls unmined tx_attempts, fetches receipts, persists cost data.
 *
 * Two-stage pipeline per attempt:
 *
 *   Stage A — Receipt persistence:
 *     1. Load up to 50 tx_attempts where mined_at IS NULL
 *     2. Fetch eth_getTransactionReceipt via chain's rpc_url
 *     3. Upsert efos_tx_receipts (authoritative)
 *     4. Denormalize cost fields onto efos_tx_attempts
 *
 *   Stage B — Time-aligned USD pricing (immutable once set):
 *     5. Lookup nearest ETH/USD FX quote at-or-before mined_at
 *     6. Apply freshness gate (chain.fx_max_age_sec, default 300s)
 *     7. Compute cost_usd_e8 = (cost_wei * eth_usd_e8) / 1e18 (BigInt)
 *     8. Persist fx_rate_id + cost_usd_e8 (only if NULL — idempotent)
 *
 * The worker uses EthersEvmRpc which returns ethers v6 native types:
 *   - receipt.gasUsed: bigint
 *   - receipt.gasPrice: bigint (effectiveGasPrice for EIP-1559)
 *   - receipt.status: number (0 | 1)
 *   - receipt.blockNumber: number
 *   - receipt.index: number
 */

import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import { toBigInt, mulBigIntStr } from '../evm/hex.js';
import { nowIso } from '../../services/efosUtil.js';
import { lookupFxAtOrBefore, fxAgeSec } from '../fx/lookup.js';
import { weiCostToUsdE8 } from '../analytics/usd.js';
import { bi } from '../analytics/bigint.js';
import { confidenceRank, DEFAULT_FX_POLICY } from '../fx/healthEvaluator.js';

const POLL_INTERVAL_MS = 20_000;
const BATCH_LIMIT = 50;
const DEFAULT_FX_MAX_AGE_SEC = 300; // 5 minutes

// ── SQL ──────────────────────────────────────────────────────────────────

const SQL_UNMINED_ATTEMPTS = `
  SELECT id, chain_key, tx_hash
  FROM efos_tx_attempts
  WHERE mined_at IS NULL
  ORDER BY created_at DESC
  LIMIT ?
`;

const SQL_CHAIN_RPC = `
  SELECT rpc_url
  FROM efos_chain_network_registry
  WHERE chain = ? AND is_enabled = 1
  LIMIT 1
`;

const SQL_CHAIN_FX_PREFS = `
  SELECT fx_source_preference, fx_max_age_sec
  FROM efos_chain_network_registry
  WHERE chain = ? AND is_enabled = 1
  LIMIT 1
`;

const SQL_UPSERT_RECEIPT = `
  INSERT INTO efos_tx_receipts
    (tx_hash, chain_key, status, block_number, transaction_index,
     gas_used, effective_gas_price, cumulative_gas_used,
     cost_wei, contract_address, logs_bloom, fetched_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(tx_hash) DO UPDATE SET
    status                = excluded.status,
    block_number          = excluded.block_number,
    transaction_index     = excluded.transaction_index,
    gas_used              = excluded.gas_used,
    effective_gas_price   = excluded.effective_gas_price,
    cumulative_gas_used   = excluded.cumulative_gas_used,
    cost_wei              = excluded.cost_wei,
    contract_address      = excluded.contract_address,
    logs_bloom            = excluded.logs_bloom,
    fetched_at            = excluded.fetched_at
`;

const SQL_UPDATE_ATTEMPT_COST = `
  UPDATE efos_tx_attempts
  SET mined_status       = ?,
      mined_block_number = ?,
      mined_at           = ?,
      cost_wei           = ?
  WHERE id = ? AND mined_at IS NULL
`;

const SQL_SET_USD_COST = `
  UPDATE efos_tx_attempts
  SET fx_rate_id        = ?,
      usd_price_source  = ?,
      cost_usd_e8       = ?,
      usd_priced_at     = ?
  WHERE id = ? AND cost_usd_e8 IS NULL
`;

const SQL_LATEST_FX_HEALTH = `
  SELECT confidence, status, primary_source, secondary_source
  FROM efos_fx_health
  WHERE base_asset = 'ETH' AND quote_asset = 'USD'
  ORDER BY evaluated_at DESC
  LIMIT 1
`;

// ── Worker ───────────────────────────────────────────────────────────────

export interface TxReceiptWorkerHandle {
  stop: () => void;
}

export function startTxReceiptWorker(
  db: Database,
  log: FastifyBaseLogger,
): TxReceiptWorkerHandle {
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  // Lazy-load EthersEvmRpc to avoid pulling ethers at import time
  let evmRpc: any = null;
  async function getEvmRpc() {
    if (!evmRpc) {
      const { EthersEvmRpc } = await import('../anchors/rpc/EthersEvmRpc.js');
      evmRpc = new EthersEvmRpc();
    }
    return evmRpc;
  }

  /**
   * Resolve the RPC URL for a chain_key.
   * chain_key format: "ethereum:mainnet" → chain = "ethereum"
   * Falls back to trying the full chain_key as chain value.
   */
  function getRpcUrl(chainKey: string): string | null {
    const chain = chainKey.includes(':') ? chainKey.split(':')[0] : chainKey;
    const row = db.prepare(SQL_CHAIN_RPC).get(chain) as { rpc_url: string } | undefined;
    if (row?.rpc_url) return row.rpc_url;

    // Fallback: try full chain_key as chain value
    if (chain !== chainKey) {
      const fallback = db.prepare(SQL_CHAIN_RPC).get(chainKey) as { rpc_url: string } | undefined;
      return fallback?.rpc_url ?? null;
    }
    return null;
  }

  /**
   * Load chain-level FX policy knobs.
   */
  function getChainFxPrefs(chainKey: string): { source: string | null; maxAgeSec: number } {
    const chain = chainKey.includes(':') ? chainKey.split(':')[0] : chainKey;
    const row = db.prepare(SQL_CHAIN_FX_PREFS).get(chain) as {
      fx_source_preference: string | null;
      fx_max_age_sec: number | null;
    } | undefined;
    return {
      source: row?.fx_source_preference ?? null,
      maxAgeSec: row?.fx_max_age_sec ?? DEFAULT_FX_MAX_AGE_SEC,
    };
  }

  /**
   * Stage B — Price a mined attempt in USD using confidence-gated FX selection.
   *
   * Selection algorithm:
   *   1. Read latest efos_fx_health snapshot.
   *   2. If confidence >= min_confidence_for_pricing AND primary fresh → use primary.
   *   3. Else if secondary fresh → use secondary (fallback).
   *   4. Else if chain has fx_source_preference → try that.
   *   5. Else block pricing (no write).
   *
   * Immutable: only writes if cost_usd_e8 IS NULL.
   */
  function priceAttemptUsd(
    attemptId: string,
    chainKey: string,
    costWei: string,
    minedAt: string,
    txHash: string,
  ): void {
    const { source: chainSourcePref, maxAgeSec } = getChainFxPrefs(chainKey);

    // Read latest FX health for confidence-gated selection
    const health = db.prepare(SQL_LATEST_FX_HEALTH).get() as {
      confidence: string; status: string;
      primary_source: string; secondary_source: string;
    } | undefined;

    const minRank = confidenceRank(DEFAULT_FX_POLICY.min_confidence_for_pricing);
    const currentRank = health ? confidenceRank(health.confidence) : 0;

    // Try sources in priority order
    let fx = null;

    if (currentRank >= minRank && health) {
      // Primary source preferred when confidence is sufficient
      fx = lookupFxAtOrBefore(db, { eventTimeIso: minedAt, source: health.primary_source });
    }

    if (!fx && health) {
      // Fallback to secondary
      fx = lookupFxAtOrBefore(db, { eventTimeIso: minedAt, source: health.secondary_source });
    }

    if (!fx && chainSourcePref) {
      // Chain-specific preference
      fx = lookupFxAtOrBefore(db, { eventTimeIso: minedAt, source: chainSourcePref });
    }

    if (!fx) {
      // Last resort: any source
      fx = lookupFxAtOrBefore(db, { eventTimeIso: minedAt });
    }

    if (!fx) {
      log.warn({ tx_hash: txHash }, 'txReceiptWorker: no FX quote available to price attempt');
      return;
    }

    // Freshness gate
    const age = fxAgeSec(minedAt, fx.observed_at);
    if (age > maxAgeSec) {
      log.warn(
        { tx_hash: txHash, age_sec: age, max_age_sec: maxAgeSec, fx_source: fx.source },
        'txReceiptWorker: FX quote too old for strict pricing',
      );
      return;
    }

    const usdE8 = weiCostToUsdE8(bi(costWei), bi(fx.price_usd_e8));

    const info = db.prepare(SQL_SET_USD_COST).run(
      fx.id,
      fx.source,
      usdE8.toString(),
      nowIso(),
      attemptId,
    );

    if (info.changes > 0) {
      log.info(
        {
          tx_hash: txHash,
          cost_usd_e8: usdE8.toString(),
          fx_source: fx.source,
          fx_age_sec: Math.round(age),
          fx_confidence: health?.confidence ?? '?',
        },
        'txReceiptWorker: USD cost persisted (confidence-gated)',
      );
    }
  }

  async function tick(): Promise<void> {
    let attempts: { id: string; chain_key: string; tx_hash: string }[];
    try {
      attempts = db.prepare(SQL_UNMINED_ATTEMPTS).all(BATCH_LIMIT) as typeof attempts;
    } catch (err: unknown) {
      log.warn({ error: (err as Error).message }, 'txReceiptWorker: db query failed');
      return;
    }

    if (attempts.length === 0) return;

    const rpc = await getEvmRpc();

    for (const a of attempts) {
      if (stopped) break;
      try {
        const rpcUrl = getRpcUrl(a.chain_key);
        if (!rpcUrl) continue; // chain not configured — skip silently

        const receipt = await rpc.getTransactionReceipt(rpcUrl, a.tx_hash);
        if (!receipt) continue; // not yet mined

        // Parse ethers v6 receipt (native types: bigint, number)
        const status = typeof receipt.status === 'number' ? receipt.status : Number(receipt.status ?? 1);
        const blockNumber = typeof receipt.blockNumber === 'number' ? receipt.blockNumber : Number(receipt.blockNumber);
        const txIndex = typeof receipt.index === 'number' ? receipt.index
          : (typeof receipt.transactionIndex === 'number' ? receipt.transactionIndex : 0);

        const gasUsed = toBigInt(receipt.gasUsed).toString();
        const effGasPrice = toBigInt(receipt.gasPrice ?? receipt.effectiveGasPrice ?? '0').toString();
        const cumulativeGasUsed = receipt.cumulativeGasUsed
          ? toBigInt(receipt.cumulativeGasUsed).toString()
          : null;

        const costWei = mulBigIntStr(gasUsed, effGasPrice);
        const t = nowIso();

        // ── Stage A: Upsert receipt (authoritative) ──
        db.prepare(SQL_UPSERT_RECEIPT).run(
          a.tx_hash,
          a.chain_key,
          status,
          blockNumber,
          txIndex,
          gasUsed,
          effGasPrice,
          cumulativeGasUsed,
          costWei,
          receipt.contractAddress ?? null,
          receipt.logsBloom ?? null,
          t,
        );

        // Denormalize cost onto the attempt
        db.prepare(SQL_UPDATE_ATTEMPT_COST).run(
          status,
          blockNumber,
          t,
          costWei,
          a.id,
        );

        log.info(
          { tx_hash: a.tx_hash, cost_wei: costWei, block: blockNumber, status },
          'txReceiptWorker: receipt persisted',
        );

        // ── Stage B: Time-aligned USD pricing (immutable) ──
        if (costWei && costWei !== '0') {
          try {
            priceAttemptUsd(a.id, a.chain_key, costWei, t, a.tx_hash);
          } catch (fxErr: unknown) {
            log.warn(
              { error: (fxErr as Error).message, tx_hash: a.tx_hash },
              'txReceiptWorker: USD pricing failed (non-fatal)',
            );
          }
        }
      } catch (err: unknown) {
        log.warn(
          { error: (err as Error).message, tx_hash: a.tx_hash },
          'txReceiptWorker: receipt fetch/persist failed',
        );
      }
    }
  }

  timer = setInterval(() => {
    if (stopped) return;
    tick().catch((err: unknown) => {
      log.warn({ error: (err as Error).message }, 'txReceiptWorker: tick failed');
    });
  }, POLL_INTERVAL_MS);

  log.info('txReceiptWorker: started (polling every 20s, Stage A+B)');

  return {
    stop() {
      stopped = true;
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
      log.info('txReceiptWorker: stopped');
    },
  };
}
