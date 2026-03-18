/**
 * EFOS Screening Seed Derivation — Hierarchical strip seeding
 *
 * Contract:
 *   strip_seed = hash32(seed_base, strip_index, channel_index, salt32)
 *
 * This is a contractual boundary. If the derivation formula changes,
 * ScreeningRuntime.runtime_version MUST be bumped.
 *
 * Guarantees:
 *   • strip N always produces the same random stream
 *   • retry/resume mid-stream is identical
 *   • behavior can be reproduced by recomputing seeds
 */

import { hashSeed32 } from './deterministic_rng.js';

/**
 * Convert a string to a stable 32-bit hash (FNV-1a variant).
 * Used to convert seed_salt strings to numeric values.
 */
export function strToU32(s: string): number {
  let h = 2166136261 >>> 0; // FNV offset basis
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619); // FNV prime
  }
  return h >>> 0;
}

/**
 * Derive a deterministic per-strip seed.
 *
 * Inputs:
 *   - seed_base:      from TransformSpec.screening.seed (int32)
 *   - strip_index:    deterministic tile/strip order index
 *   - channel_index:  per-channel screening (0 for single-pass, K/C/M/Y for multi)
 *   - seed_salt:      engine + algo version string (pins behavior across releases)
 *
 * Returns: 32-bit unsigned integer suitable for PRNG initialization.
 */
export function deriveStripSeed(args: {
  seed_base: number;
  strip_index: number;
  channel_index?: number;
  seed_salt: string;
}): number {
  const salt32 = strToU32(args.seed_salt);
  return hashSeed32(
    args.seed_base | 0,
    args.strip_index | 0,
    (args.channel_index ?? 0) | 0,
    salt32,
  );
}
