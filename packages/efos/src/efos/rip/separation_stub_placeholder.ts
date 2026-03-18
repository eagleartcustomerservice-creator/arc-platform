/**
 * Separation Stub — Placeholder RGB → N-channel separation
 *
 * This is an intentionally simple but contract-correct implementation of
 * SeparationStubResult.  It lets the full pipeline (ChannelSet → separation
 * → per-channel screening → checksums → strip events) be assembled and
 * tested today without ICC-based colour transforms.
 *
 * Algorithm (deterministic, no external state):
 *   C  = 1 - R
 *   M  = 1 - G
 *   Y  = 1 - B
 *   K  = min(C, M, Y)          basic under-colour removal
 *   PK = K  (photo black = K)
 *   MK = K  (matte black = K)
 *   LC = C * 0.5               light cyan ≈ half-density
 *   LM = M * 0.5               light magenta ≈ half-density
 *   GY = K * 0.8               grey from K
 *  LGY = K * 0.5               light grey from K
 *   O  = 0  (extended gamut — placeholder zero until real separation)
 *   G  = 0
 *   V  = 0
 *   <custom> = 0
 *
 * All values are clamped to [0, 1].  Any channel in ordered_channels that
 * is not explicitly mapped above receives a zero plane.
 *
 * Swap-in contract: replace this file with an ICC-based implementation that
 * satisfies `(args) => SeparationStubResult` with the same type signature.
 */

import type { ChannelKey, ChannelSetV1 } from './channelset_types.js';
import type {
  SeparationInputRGB,
  SeparationStubResult,
} from './separation_contract.js';

// ── Internal helpers ──────────────────────────────────────────────────────────

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function planeStats(a: Float32Array): { min: number; max: number; mean: number } {
  let min = Infinity, max = -Infinity, sum = 0;
  for (let i = 0; i < a.length; i++) {
    const v = a[i]!;
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  return {
    min:  a.length === 0 ? 0 : min,
    max:  a.length === 0 ? 0 : max,
    mean: a.length === 0 ? 0 : sum / a.length,
  };
}

// ── Public API ────────────────────────────────────────────────────────────────

export interface SeparatePlaceholderArgs {
  channelset: ChannelSetV1;
  channelset_sha256: string;
  input: SeparationInputRGB;
}

/**
 * Convert an RGB float strip into device-space channel planes using the
 * placeholder CMY(K) formula.
 *
 * Output planes are in `channelset.ordered_channels` order.
 * Every channel in ordered_channels is present in the result, even if
 * `per_channel[key].enabled === false` (the plane will be all zeros).
 */
export function separateRGBToChannelsPlaceholder(
  args: SeparatePlaceholderArgs,
): SeparationStubResult {
  const { channelset, channelset_sha256, input } = args;
  const { w, h, rgb } = input;
  const n = w * h;

  if (rgb.length !== n * 3) {
    throw new Error(
      `separateRGBToChannelsPlaceholder: rgb.length=${rgb.length} ` +
      `expected ${n * 3} (w=${w} h=${h})`,
    );
  }

  // Allocate one zero-initialised Float32Array per channel
  const out: Record<ChannelKey, Float32Array> = {};
  for (const ch of channelset.ordered_channels) {
    out[ch] = new Float32Array(n);
  }

  // Per-pixel separation
  for (let i = 0; i < n; i++) {
    const r = clamp01(rgb[i * 3 + 0]!);
    const g = clamp01(rgb[i * 3 + 1]!);
    const b = clamp01(rgb[i * 3 + 2]!);

    const C = clamp01(1 - r);
    const M = clamp01(1 - g);
    const Y = clamp01(1 - b);
    const K = clamp01(Math.min(C, M, Y));

    if (out['C'])   out['C']![i]   = C;
    if (out['M'])   out['M']![i]   = M;
    if (out['Y'])   out['Y']![i]   = Y;

    // Black channels — all map to K in the placeholder
    if (out['K'])   out['K']![i]   = K;
    if (out['PK'])  out['PK']![i]  = K;
    if (out['MK'])  out['MK']![i]  = K;

    // Light inks — scaled variants
    if (out['LC'])  out['LC']![i]  = C * 0.5;
    if (out['LM'])  out['LM']![i]  = M * 0.5;
    if (out['GY'])  out['GY']![i]  = K * 0.8;
    if (out['LGY']) out['LGY']![i] = K * 0.5;

    // Extended gamut — zero until real separation is implemented
    // (O, G, V, and any unknown custom key remain at 0)
  }

  // Build ordered planes array + stats
  const planes = channelset.ordered_channels.map(key => ({
    key,
    data: out[key]!,
  }));

  const stats: Record<ChannelKey, { min: number; max: number; mean: number }> = {};
  for (const p of planes) {
    stats[p.key] = planeStats(p.data);
  }

  return {
    planes,
    diagnostics: {
      method:            'placeholder_linear',
      channelset_sha256,
      stats,
    },
  };
}
