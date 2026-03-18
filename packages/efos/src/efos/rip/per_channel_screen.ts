/**
 * EFOS Per-Channel Screening — Plane-by-plane ED with deterministic seeds
 *
 * Orchestrates the full channel-plane pipeline:
 *
 *   ChannelPlaneF32[] (C,M,Y,K… or RGB interim)
 *     → for each plane:
 *         1. derive per-channel deterministic strip seed
 *         2. apply N-level ED (ditherErrorDiffusionNLevel)
 *         3. compute u8 checksum (sha256U8)
 *         4. optionally pack to 1bpp (binary planes only)
 *         5. compute packed checksum
 *     → emit PerChannelScreenResult
 *
 * Seed derivation contract (immutable):
 *   channel_index = stable index derived from sorted channel keys
 *   strip_seed = deriveStripSeed({
 *     seed_base, strip_index, channel_index,
 *     seed_salt: `${seed_salt}|${params_sha256}|ch:${channel_key}`
 *   })
 *
 * The per-channel suffix `|ch:${key}` ensures each channel gets an
 * independent PRNG stream even if (seed_base, strip_index) is shared.
 *
 * Non-binary planes (levels > 2) silently skip 1bpp packing — no error,
 * just no packed output for that channel. This is logged in the result
 * metadata so callers can audit which planes were packed.
 */

import {
  ditherErrorDiffusionNLevel,
  type EdRuntimeN,
} from './dither_error_diffusion_nlevel.js';
import { deriveStripSeed } from './screening_seed.js';
import { sha256U8 } from './strip_checksums.js';
import { pack1bpp } from './pack_bits.js';

// ── Types ──────────────────────────────────────────────────────────────────

export type ChannelKey = string; // 'C','M','Y','K','LC','LM','PK','MK', RGB, etc.

/** A single channel plane as float32 (0..1). Input to screening. */
export interface ChannelPlaneF32 {
  key: ChannelKey;
  data: Float32Array; // length = w * h, values in [0..1]
}

/** Screened u8 output for a single channel. */
export interface ChannelPlaneU8 {
  key: ChannelKey;
  data: Uint8Array;  // values in rt.quant.levelValuesU8
  sha256: string;    // sha256(data)
}

/** Packed-bit output for a single binary channel. */
export interface ChannelPlanePacked {
  key: ChannelKey;
  format: '1bpp';
  packed: Uint8Array;
  sha256: string;    // sha256(packed)
  row_bytes: number; // ceil(w / 8)
}

/** Full result of one screenPerChannelED call. */
export interface PerChannelScreenResult {
  planes_u8: ChannelPlaneU8[];
  /**
   * Packed planes — only present for binary channels (levels=2) when
   * pack_1bpp=true. Channels with levels>2 are omitted silently.
   * Undefined if pack_1bpp was false.
   */
  planes_packed?: ChannelPlanePacked[];
  /** Convenience: JSON-serializable map of u8 checksums. */
  u8_sha256_map: Record<ChannelKey, string>;
  /** JSON-serializable map of packed checksums (binary channels only). */
  packed_sha256_map: Record<ChannelKey, string>;
  /** '1bpp' if any planes were packed, or null if none. */
  packed_format: '1bpp' | null;
  /** Packed row stride in bytes (ceil(w/8)) — same for all 1bpp channels. */
  packed_row_bytes: number | null;
}

/** Arguments for screenPerChannelED. */
export interface ScreenPerChannelArgs {
  /** Float32 channel planes to screen. */
  planes: ChannelPlaneF32[];
  w: number;
  h: number;

  /**
   * Pre-built EdRuntimeN per channel key.
   * Must include a QuantizationRuntime (quant) for N-level output.
   * Clone and swap quant to get per-channel quantization levels.
   */
  edRuntimeByChannel: Record<ChannelKey, EdRuntimeN>;

  // ── Determinism inputs ──────────────────────────────────────────────────
  seed_base: number;
  strip_index: number;
  /** Engine + algo version string (outer seed salt). */
  seed_salt: string;
  /** SHA-256 of canonical screening params (from ScreeningRuntimeV1). */
  params_sha256: string;

  // ── Packing ─────────────────────────────────────────────────────────────
  /**
   * If true, generate 1bpp packed output for any plane whose
   * quantization runtime has exactly 2 levels (binary).
   * Non-binary planes are skipped without error.
   */
  pack_1bpp?: boolean;
}

// ── Core function ──────────────────────────────────────────────────────────

/**
 * Screen all channel planes with per-channel deterministic seed streams.
 *
 * Determinism contract:
 *   same (planes, w, h, edRuntimeByChannel, seed_base, strip_index,
 *         seed_salt, params_sha256, pack_1bpp)
 *   → identical PerChannelScreenResult byte-for-byte.
 */
export function screenPerChannelED(args: ScreenPerChannelArgs): PerChannelScreenResult {
  const { planes, w, h, edRuntimeByChannel, seed_base, strip_index,
          seed_salt, params_sha256 } = args;

  // Stable channel ordering for reproducible channel_index assignment.
  // Using sorted keys guarantees the same index regardless of input order.
  const stableKeys = [...planes.map(p => p.key)].sort();

  const planes_u8:     ChannelPlaneU8[]     = [];
  const planes_packed: ChannelPlanePacked[] = [];
  const u8_sha256_map:     Record<string, string> = {};
  const packed_sha256_map: Record<string, string> = {};

  for (const plane of planes) {
    // ── Per-channel seed derivation ──────────────────────────────────────
    // channel_index: stable position in sorted key list (0-based)
    const chIndex  = stableKeys.indexOf(plane.key);
    const stripSeed = deriveStripSeed({
      seed_base,
      strip_index,
      channel_index: chIndex < 0 ? 0 : chIndex,
      // Per-channel suffix ensures independent PRNG stream per plane
      seed_salt: `${seed_salt}|${params_sha256}|ch:${plane.key}`,
    });

    // ── Retrieve runtime for this channel ────────────────────────────────
    const rt = edRuntimeByChannel[plane.key];
    if (!rt) {
      throw new Error(`screenPerChannelED: no edRuntime configured for channel "${plane.key}"`);
    }

    // ── N-level ED ──────────────────────────────────────────────────────
    const outU8   = ditherErrorDiffusionNLevel(plane.data, w, h, rt, stripSeed);
    const outSha  = sha256U8(outU8);

    planes_u8.push({ key: plane.key, data: outU8, sha256: outSha });
    u8_sha256_map[plane.key] = outSha;

    // ── Optional 1bpp packing (binary planes only) ───────────────────────
    if (args.pack_1bpp && rt.quant.levels === 2) {
      const packed      = pack1bpp(outU8, w, h);
      const packedSha   = sha256U8(packed);
      const rowBytes    = Math.ceil(w / 8);

      planes_packed.push({
        key:       plane.key,
        format:    '1bpp',
        packed,
        sha256:    packedSha,
        row_bytes: rowBytes,
      });
      packed_sha256_map[plane.key] = packedSha;
    }
  }

  // Determine packed metadata (same for all 1bpp planes)
  const anyPacked      = planes_packed.length > 0;
  const packed_format  = anyPacked ? '1bpp' : null;
  const packed_row_bytes = anyPacked ? Math.ceil(w / 8) : null;

  return {
    planes_u8,
    planes_packed:      args.pack_1bpp ? planes_packed : undefined,
    u8_sha256_map,
    packed_sha256_map,
    packed_format,
    packed_row_bytes,
  };
}
