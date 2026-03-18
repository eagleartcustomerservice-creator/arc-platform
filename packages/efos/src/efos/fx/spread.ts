/**
 * BigInt-safe spread computation between two price quotes.
 *
 * spread_bps = |p − s| / mid × 10 000
 *
 * Uses pure BigInt arithmetic — no floats in the hot path.
 * Extra ×1000 factor for sub-bps precision, then rounded.
 */

/**
 * Compute the spread in basis points (bps) between two price_usd_e8 values.
 * Returns an integer (rounded to nearest bps).
 *
 * @param p - primary price_usd_e8 (bigint)
 * @param s - secondary price_usd_e8 (bigint)
 * @returns spread in bps (integer)
 */
export function spreadBps(p: bigint, s: bigint): number {
  const diff = p >= s ? p - s : s - p;
  const mid = (p + s) / 2n;
  if (mid === 0n) return 0;
  // (diff / mid) * 10_000, with extra ×1000 factor for rounding precision
  const bps1000 = (diff * 10_000n * 1_000n) / mid;
  return Number((bps1000 + 500n) / 1_000n); // round to nearest
}
