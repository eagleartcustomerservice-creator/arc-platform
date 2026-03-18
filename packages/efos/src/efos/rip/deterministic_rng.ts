/**
 * EFOS Deterministic RNG — SplitMix32
 *
 * Requirements:
 *   • Same inputs → same outputs across restarts, platforms
 *   • Fast (called per pixel/strip in the screening pipeline)
 *   • No reliance on JS Math.random or platform-specific entropy
 *
 * Uses SplitMix32: simple, well-distributed, platform-stable 32-bit PRNG.
 * All operations use unsigned 32-bit arithmetic via `>>> 0`.
 */

/**
 * Coerce to unsigned 32-bit integer.
 */
export function u32(n: number): number {
  return n >>> 0;
}

/**
 * Single-value 32-bit mix (avalanche function).
 * Based on splitmix32 / murmurhash3 finalization.
 */
export function mix32(x: number): number {
  x = u32(x + 0x9e3779b9);
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return u32(x);
}

/**
 * Combine multiple 32-bit parts into a single deterministic 32-bit seed.
 * Iteratively mixes each part into accumulator.
 */
export function hashSeed32(...parts: number[]): number {
  let x = 0;
  for (const p of parts) {
    x = mix32(x ^ u32(p));
  }
  return u32(x);
}

/**
 * Create a deterministic SplitMix-like PRNG from a 32-bit seed.
 *
 * Returns:
 *   - nextU32(): next random 32-bit unsigned integer
 *   - nextFloat(): next random float in [0, 1) with 24-bit mantissa precision
 */
export function makeRng(seed: number) {
  let state = u32(seed);

  return {
    /**
     * Advance state and return next unsigned 32-bit integer.
     */
    nextU32(): number {
      state = mix32(state);
      return state;
    },

    /**
     * Advance state and return float in [0, 1).
     * Uses 24-bit mantissa for IEEE 754 double precision.
     */
    nextFloat(): number {
      // Shift right 8 bits → 24-bit value, divide by 2^24
      return (this.nextU32() >>> 8) / 0x01000000;
    },
  };
}

/** Type for the PRNG object returned by makeRng. */
export type DeterministicRng = ReturnType<typeof makeRng>;
