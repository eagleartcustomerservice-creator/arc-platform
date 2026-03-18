/**
 * BigInt-safe USD conversion utilities.
 *
 * All values are represented as BigInt to preserve precision.
 *
 *   cost_usd_e8 = (cost_wei * eth_usd_e8) / 1e18
 */

/** Convert a wei cost to USD × 1e8 (integer, truncated). */
export function weiToUsdE8(costWei: bigint, ethUsdE8: bigint): bigint {
  // (wei * usd_e8) / 1e18
  return (costWei * ethUsdE8) / 1_000_000_000_000_000_000n;
}

/** Alias for spec compatibility. */
export const weiCostToUsdE8 = weiToUsdE8;

/**
 * Format a USD×1e8 BigInt as a decimal USD string.
 *
 *   123456789n  → "1.23456789"
 *   100000000n  → "1.00000000"
 *   5n          → "0.00000005"
 */
export function usdE8ToUsdString(usdE8: bigint): string {
  const sign = usdE8 < 0n ? '-' : '';
  const abs  = usdE8 < 0n ? -usdE8 : usdE8;
  const s    = abs.toString();

  const whole = s.length > 8 ? s.slice(0, s.length - 8) : '0';
  const frac  = s.length > 8 ? s.slice(s.length - 8)    : s.padStart(8, '0');

  return `${sign}${whole}.${frac}`;
}

/**
 * Convert USD×1e8 to whole cents (integer division).
 *   312345678901n → 31234567n  (31,234,567 cents = $312,345.67)
 */
export function usdE8ToCents(usdE8: bigint): bigint {
  return usdE8 / 1_000_000n;
}

/**
 * Format USD×1e8 as a compact human-readable USD string.
 *
 *   312345678901n → "$3,123.45"
 */
export function fmtUsd(usdE8: bigint): string {
  const s = usdE8ToUsdString(usdE8);
  const [whole, frac = '00'] = s.replace('-', '').split('.');
  const sign = usdE8 < 0n ? '-' : '';
  const commas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}$${commas}.${frac.slice(0, 2)}`;
}
