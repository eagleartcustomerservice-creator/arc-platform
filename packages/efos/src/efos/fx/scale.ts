/**
 * String → integer-scaled utility (no float arithmetic).
 *
 * Converts a decimal price string like "3123.45678901" to a BigInt-string
 * scaled by 10^scale without ever passing through JS floats.
 *
 *   decimalToIntScaled("3123.45678901", 8) → "312345678901"
 *   decimalToIntScaled("3123",          8) → "312300000000"
 *   decimalToIntScaled("0.00000001",    8) → "1"
 */
export function decimalToIntScaled(dec: string, scale: number): string {
  const s = dec.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) {
    throw new Error(`decimalToIntScaled: bad decimal value: "${dec}"`);
  }

  const [whole, fracRaw = ''] = s.split('.');

  // Pad / truncate fractional part to exactly `scale` digits
  const frac = (fracRaw + '0'.repeat(scale)).slice(0, scale);

  // Concatenate as an integer and drop any leading zeros (BigInt handles it)
  return BigInt(whole + frac).toString();
}
