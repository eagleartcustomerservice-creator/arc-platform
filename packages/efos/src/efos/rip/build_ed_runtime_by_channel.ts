/**
 * Build EdRuntimeN map from ChannelSetV1
 *
 * Bridges the ChannelSet registry (device-space contract) and the
 * per-channel ED screener (screenPerChannelED).
 *
 * Given:
 *   • A ChannelSetV1 with per-channel quantization policies
 *   • Global ED screening params from the TransformSpec (kernel / noise / etc.)
 *
 * Produces:
 *   • A Record<ChannelKey, EdRuntimeN> ready to pass to screenPerChannelED
 *
 * Channels with per_channel[key].enabled === false are excluded from the map.
 * Channels with per_channel[key].screening_override can override strength
 * or noise_amount on a per-channel basis (e.g. light inks).
 */

import type { ChannelKey, ChannelSetV1 } from './channelset_types.js';
import { buildQuantizationRuntime }       from './quantization_levels.js';
import { edWeights }                      from './ed_kernels.js';
import type { EdRuntimeN }                from './dither_error_diffusion_nlevel.js';
import type { EdgeHandling }              from './dither_error_diffusion.js';

// ── Params ────────────────────────────────────────────────────────────────────

/** Global ED params from TransformSpec.screening.params */
export interface GlobalEdParams {
  kernel:        'floyd_steinberg' | 'cortex_judice_ninke' | 'stucki' | 'atkinson';
  serpentine:    boolean;
  strength:      number;
  noise_enabled: boolean;
  noise_amount:  number;
  edge_handling: 'clamp' | 'wrap' | 'mirror';
}

// ── Builder ───────────────────────────────────────────────────────────────────

/**
 * Build a per-channel `EdRuntimeN` map from a ChannelSetV1 and global ED params.
 *
 * @param channelset - The active ChannelSet for the job
 * @param ed         - Global ED screening params (from TransformSpec)
 * @returns A map from ChannelKey → EdRuntimeN for every enabled channel
 *
 * @example
 * ```ts
 * const runtimeMap = buildEdRuntimeByChannel({
 *   channelset: cs,
 *   ed: { kernel: 'floyd_steinberg', serpentine: true, strength: 1.0,
 *         noise_enabled: false, noise_amount: 0, edge_handling: 'clamp' },
 * });
 * const result = screenPerChannelED({ planes, edRuntimeByChannel: runtimeMap, ... });
 * ```
 */
export function buildEdRuntimeByChannel(args: {
  channelset: ChannelSetV1;
  ed:         GlobalEdParams;
}): Record<ChannelKey, EdRuntimeN> {
  const { channelset, ed } = args;
  const map: Record<string, EdRuntimeN> = {};

  const weights = edWeights(ed.kernel);

  for (const key of channelset.ordered_channels) {
    const pc = channelset.per_channel[key];

    // Skip missing or explicitly-disabled channels
    if (!pc || pc.enabled === false) continue;

    const quant = buildQuantizationRuntime(pc.quantization);

    map[key] = {
      kernel:        ed.kernel,
      serpentine:    ed.serpentine,
      strength:      pc.screening_override?.strength      ?? ed.strength,
      noise_enabled: ed.noise_enabled,
      noise_amount:  pc.screening_override?.noise_amount  ?? ed.noise_amount,
      edge_handling: ed.edge_handling as EdgeHandling,
      weights,
      quant,
    };
  }

  return map as Record<ChannelKey, EdRuntimeN>;
}
