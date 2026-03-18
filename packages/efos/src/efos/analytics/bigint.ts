/**
 * BigInt-safe analytics helpers for on-chain cost data.
 *
 * All cost_wei values in the DB are stored as TEXT (decimal strings).
 * These helpers perform aggregation in JS using native BigInt to avoid
 * SQLite CAST(cost_wei AS INTEGER) overflow beyond 2^53.
 */

/**
 * Coerce any plausible value to bigint (null → 0n).
 * Handles: bigint, number, hex string, decimal string, null/undefined.
 */
export function bi(x: unknown): bigint {
  if (x === null || x === undefined) return 0n;
  if (typeof x === 'bigint') return x;
  if (typeof x === 'number') return BigInt(Math.trunc(x));
  const s = String(x).trim();
  if (s === '' || s === 'null' || s === 'undefined') return 0n;
  // hex string (0x...)
  if (s.startsWith('0x') || s.startsWith('0X')) return BigInt(s);
  return BigInt(s);
}

/**
 * Convert wei (bigint) → gwei string (integer division, truncated).
 * For display convenience; never loses precision on the gwei portion.
 */
export function toGweiString(wei: bigint): string {
  return (wei / 1_000_000_000n).toString();
}

/**
 * Nearest-rank quantile for a **pre-sorted** bigint array.
 * Returns 0n for empty arrays.
 *
 * @param sorted - ascending-sorted bigint values
 * @param q - quantile in [0, 1], e.g. 0.50 for p50, 0.95 for p95
 */
export function quantileBigInt(sorted: bigint[], q: number): bigint {
  if (sorted.length === 0) return 0n;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(q * sorted.length) - 1),
  );
  return sorted[idx];
}

/**
 * Sum an array of bigint values.
 */
export function sumBigInt(values: bigint[]): bigint {
  let total = 0n;
  for (const v of values) total += v;
  return total;
}

/**
 * Average of bigint values (integer division). Returns 0n for empty arrays.
 */
export function avgBigInt(values: bigint[]): bigint {
  if (values.length === 0) return 0n;
  return sumBigInt(values) / BigInt(values.length);
}

/**
 * Sort an array of bigint values ascending (returns new array).
 */
export function sortBigIntAsc(values: bigint[]): bigint[] {
  return [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
