/**
 * USD Cost Backfill Job
 *
 * Fills `cost_usd_e8`, `fx_rate_id`, `usd_price_source`, and `usd_priced_at`
 * on `efos_tx_attempts` rows that were mined before migration 167 added the
 * USD cost columns, or before the txReceiptWorker FX-lookup path was deployed.
 *
 * Eligible row: cost_wei IS NOT NULL AND mined_at IS NOT NULL AND cost_usd_e8 IS NULL
 *
 * For each eligible row the job:
 *   1. Looks up the nearest ETH/USD FX quote at-or-before mined_at
 *   2. Computes cost_usd_e8 via weiToUsdE8 (BigInt)
 *   3. UPDATEs the row (WHERE cost_usd_e8 IS NULL — idempotent)
 *
 * Returns a BackfillResult describing how many rows were priced vs skipped.
 */

import type { Database } from 'better-sqlite3';
import type { FastifyBaseLogger } from 'fastify';
import { lookupFxAtOrBefore } from '../efos/fx/lookup.js';
import { weiToUsdE8 } from '../efos/analytics/usd.js';
import { bi } from '../efos/analytics/bigint.js';
import { nowIso } from '../services/efosUtil.js';

// ── SQL ──────────────────────────────────────────────────────────────────────

const SQL_ELIGIBLE = `
  SELECT id, mined_at, cost_wei
  FROM efos_tx_attempts
  WHERE cost_wei IS NOT NULL
    AND mined_at IS NOT NULL
    AND cost_usd_e8 IS NULL
  ORDER BY mined_at ASC
  LIMIT ?
`;

const SQL_SET_USD = `
  UPDATE efos_tx_attempts
  SET fx_rate_id       = ?,
      usd_price_source = ?,
      cost_usd_e8      = ?,
      usd_priced_at    = ?
  WHERE id = ? AND cost_usd_e8 IS NULL
`;

// ── Types ─────────────────────────────────────────────────────────────────────

export interface BackfillOptions {
  /** Maximum rows to process per call (default 500). */
  limit?: number;
  /** If true, calculate but do not write (default false). */
  dry_run?: boolean;
}

export interface BackfillResult {
  eligible: number;
  priced: number;
  skipped_no_fx: number;
  dry_run: boolean;
  duration_ms: number;
}

// ── Core job ─────────────────────────────────────────────────────────────────

export async function runUsdCostBackfill(
  db: Database,
  opts: BackfillOptions = {},
  log?: FastifyBaseLogger,
): Promise<BackfillResult> {
  const t0 = Date.now();
  const limit = Math.min(Number(opts.limit) || 500, 2_000);
  const dryRun = opts.dry_run === true;

  const rows = db.prepare(SQL_ELIGIBLE).all(limit) as Array<{
    id: string;
    mined_at: string;
    cost_wei: string;
  }>;

  let priced = 0;
  let skipped = 0;

  for (const row of rows) {
    const fx = lookupFxAtOrBefore(db, { eventTimeIso: row.mined_at });
    if (!fx) {
      skipped++;
      log?.debug({ attempt_id: row.id, mined_at: row.mined_at }, 'usdCostBackfill: no FX quote found, skipping');
      continue;
    }

    const usdE8 = weiToUsdE8(bi(row.cost_wei), bi(fx.price_usd_e8));

    if (!dryRun) {
      const info = db.prepare(SQL_SET_USD).run(
        fx.id,
        fx.source,
        usdE8.toString(),
        nowIso(),
        row.id,
      );
      if (info.changes > 0) priced++;
    } else {
      priced++;
    }
  }

  const result: BackfillResult = {
    eligible: rows.length,
    priced,
    skipped_no_fx: skipped,
    dry_run: dryRun,
    duration_ms: Date.now() - t0,
  };

  if (rows.length > 0) {
    log?.info(result, 'usdCostBackfill: complete');
  }

  return result;
}

/**
 * Fire-and-forget startup trigger.
 * Runs the backfill in the background without blocking server boot.
 */
export function scheduleStartupBackfill(
  db: Database,
  log?: FastifyBaseLogger,
): void {
  setImmediate(() => {
    runUsdCostBackfill(db, { limit: 500 }, log).catch((err) => {
      log?.warn({ err }, 'usdCostBackfill: startup backfill failed (non-fatal)');
    });
  });
}
