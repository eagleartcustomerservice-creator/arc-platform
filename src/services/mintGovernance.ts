/**
 * Mint Governance Service
 *
 * Rate limiting and cost tracking for blockchain mint operations.
 * Prevents uncontrolled gas spend by enforcing per-user daily caps
 * and recording every mint attempt with gas cost estimates.
 */

import { randomUUID } from 'crypto';

/** Configurable daily mint cap (env-overridable) */
export const MINT_DAILY_CAP = parseInt(process.env.MINT_DAILY_CAP || '50', 10);

export interface MintAllowedResult {
  allowed: boolean;
  remaining: number;
  daily_count: number;
  daily_cap: number;
  reason?: string;
}

export interface MintAttemptOpts {
  tokenId?: string;
  masterId?: string;
  requestedBy: string;
}

export interface MintResultOpts {
  txHash?: string;
  gasUsedWei?: string;
  gasPriceGwei?: string;
  estimatedCostUsd?: number;
  status: 'submitted' | 'confirmed' | 'failed';
  errorMessage?: string;
}

/**
 * Check if a user is allowed to mint (daily rate limit).
 */
export function checkMintAllowed(db: any, personId: string): MintAllowedResult {
  const today = new Date().toISOString().split('T')[0];

  const row: any = db
    .prepare('SELECT daily_mint_count, daily_reset_at, lifetime_mint_count FROM mint_rate_limits WHERE person_id = ?')
    .get(personId);

  if (!row) {
    // First mint — create rate limit row
    db.prepare(
      'INSERT INTO mint_rate_limits (person_id, daily_mint_count, daily_reset_at, lifetime_mint_count) VALUES (?, 0, ?, 0)',
    ).run(personId, today);
    return { allowed: true, remaining: MINT_DAILY_CAP, daily_count: 0, daily_cap: MINT_DAILY_CAP };
  }

  // Reset daily counter if new day
  if (!row.daily_reset_at || row.daily_reset_at < today) {
    db.prepare('UPDATE mint_rate_limits SET daily_mint_count = 0, daily_reset_at = ? WHERE person_id = ?').run(
      today,
      personId,
    );
    row.daily_mint_count = 0;
  }

  const remaining = MINT_DAILY_CAP - row.daily_mint_count;
  const allowed = remaining > 0;

  return {
    allowed,
    remaining: Math.max(0, remaining),
    daily_count: row.daily_mint_count,
    daily_cap: MINT_DAILY_CAP,
    reason: allowed ? undefined : `Daily mint cap (${MINT_DAILY_CAP}) reached`,
  };
}

/**
 * Record a mint attempt (status = 'pending').
 */
export function recordMintAttempt(db: any, opts: MintAttemptOpts): string {
  const mintId = `mint_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const now = new Date().toISOString();
  const today = now.split('T')[0];

  db.prepare(
    `
    INSERT INTO mint_operations (mint_id, token_id, master_id, requested_by, status, created_at)
    VALUES (?, ?, ?, ?, 'pending', ?)
  `,
  ).run(mintId, opts.tokenId || null, opts.masterId || null, opts.requestedBy, now);

  // Increment daily + lifetime counters
  db.prepare(
    `
    INSERT INTO mint_rate_limits (person_id, daily_mint_count, daily_reset_at, lifetime_mint_count)
    VALUES (?, 1, ?, 1)
    ON CONFLICT(person_id) DO UPDATE SET
      daily_mint_count = CASE
        WHEN daily_reset_at < ? THEN 1
        ELSE daily_mint_count + 1
      END,
      daily_reset_at = ?,
      lifetime_mint_count = lifetime_mint_count + 1
  `,
  ).run(opts.requestedBy, today, today, today);

  return mintId;
}

/**
 * Record the outcome of a mint operation.
 */
export function recordMintResult(db: any, mintId: string, result: MintResultOpts): void {
  const now = new Date().toISOString();

  db.prepare(
    `
    UPDATE mint_operations
    SET tx_hash = ?,
        gas_used_wei = ?,
        gas_price_gwei = ?,
        estimated_cost_usd = ?,
        status = ?,
        error_message = ?,
        confirmed_at = CASE WHEN ? = 'confirmed' THEN ? ELSE NULL END
    WHERE mint_id = ?
  `,
  ).run(
    result.txHash || null,
    result.gasUsedWei || null,
    result.gasPriceGwei || null,
    result.estimatedCostUsd || null,
    result.status,
    result.errorMessage || null,
    result.status,
    now,
    mintId,
  );
}

/**
 * Estimate gas cost in USD.
 */
export function estimateGasCostUSD(gasUsed: number, gasPriceGwei: number, ethPriceUSD: number): number {
  const gasCostEth = (gasUsed * gasPriceGwei) / 1e9;
  return parseFloat((gasCostEth * ethPriceUSD).toFixed(6));
}

/**
 * Get mint stats (for monitoring / dashboards).
 */
export function getMintStats(db: any, days: number = 30): any {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const stats: any = db
    .prepare(
      `
    SELECT
      COUNT(*) as total_mints,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count,
      COALESCE(SUM(estimated_cost_usd), 0) as total_gas_usd,
      COALESCE(AVG(estimated_cost_usd), 0) as avg_gas_per_mint
    FROM mint_operations
    WHERE created_at >= ?
  `,
    )
    .get(since);

  return {
    period_days: days,
    total_mints: stats.total_mints || 0,
    failed_count: stats.failed_count || 0,
    total_gas_usd: parseFloat((stats.total_gas_usd || 0).toFixed(4)),
    avg_gas_per_mint: parseFloat((stats.avg_gas_per_mint || 0).toFixed(4)),
  };
}

/**
 * Get per-user daily mint report.
 */
export function getDailyMintReport(db: any): any[] {
  return db
    .prepare(
      `
    SELECT person_id, daily_mint_count, daily_reset_at, lifetime_mint_count
    FROM mint_rate_limits
    WHERE daily_mint_count > 0
    ORDER BY daily_mint_count DESC
  `,
    )
    .all();
}
