/**
 * EVM Hex / BigInt conversion utilities.
 *
 * Safely converts between hex strings (0x-prefixed), decimal strings,
 * bigints, and numbers. Handles both raw JSON-RPC hex values and
 * ethers v6 native bigint/number types.
 */

/**
 * Convert any EVM numeric value (hex string, decimal string, bigint, number) to bigint.
 * Throws on invalid input.
 */
export function toBigInt(x: unknown): bigint {
  if (typeof x === 'bigint') return x;
  if (typeof x === 'number') return BigInt(x);
  if (typeof x === 'string') {
    const trimmed = x.trim();
    if (trimmed.startsWith('0x') || trimmed.startsWith('0X')) return BigInt(trimmed);
    return BigInt(trimmed); // decimal string
  }
  throw new Error(`toBigInt: invalid value: ${String(x)}`);
}

/**
 * Convert any EVM numeric value to a safe JS integer.
 * Throws on overflow (value > Number.MAX_SAFE_INTEGER).
 */
export function toInt(x: unknown): number {
  const b = toBigInt(x);
  const n = Number(b);
  if (!Number.isSafeInteger(n)) {
    throw new Error(`toInt: value exceeds safe integer range: ${b.toString()}`);
  }
  return n;
}

/**
 * Multiply two bigint-compatible values and return the result as a decimal string.
 * Used for cost computation: gasUsed * effectiveGasPrice.
 */
export function mulBigIntStr(a: unknown, b: unknown): string {
  return (toBigInt(a) * toBigInt(b)).toString();
}
