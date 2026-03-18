/**
 * ChannelSet — Device-Space Plane Contract v1
 *
 * A ChannelSet is the immutable, versioned specification for a printer
 * family's ink channel line-up.  It answers:
 *
 *   1. Which channels are present?           → ordered_channels
 *   2. In what canonical order?              → ordered_channels index = RIP channel_index
 *   3. What quantization applies per channel? → per_channel[key].quantization
 *   4. What black-mode rules apply?           → rules
 *
 * The sha256 of the canonical JSON is the immutability anchor.
 * Any field change → new sha256 → new DB row → new job linkage.
 */

// ── ChannelKey ────────────────────────────────────────────────────────────────

/** All known EFOS ink channel identifiers.  String fallback allows future
 *  custom channels (e.g. "FL" for fluorescent inks) without a schema bump. */
export type ChannelKey =
  | 'C'                   // Cyan
  | 'LC'                  // Light Cyan
  | 'M'                   // Magenta
  | 'LM'                  // Light Magenta
  | 'Y'                   // Yellow
  | 'K'                   // Black (generic / single-black printers)
  | 'PK'                  // Photo Black (Epson)
  | 'MK'                  // Matte Black (Epson)
  | 'MBK'                 // Matte Black (Canon)
  | 'BK'                  // Photo Black (Canon)
  | 'PC'                  // Photo Cyan (Canon)
  | 'PM'                  // Photo Magenta (Canon)
  | 'PGY'                 // Photo Grey (Canon)
  | 'GY'                  // Grey
  | 'LGY'                 // Light Grey
  | 'O'                   // Orange (extended gamut)
  | 'G'                   // Green  (extended gamut)
  | 'V'                   // Violet (extended gamut)
  | 'R'                   // Red (Canon extended gamut)
  | 'CO'                  // Chroma Optimizer (Canon clear coat)
  | 'B'                   // Blue (Canon extended gamut)
  | string;               // custom future channels

// ── Quantization policy (per-channel) ────────────────────────────────────────

/** Quantization levels supported in the current RIP build.
 *  Maps cleanly to `QuantizationSpec.levels` in quantization_levels.ts. */
export type QuantizationLevels = 2 | 4 | 8 | 16 | 32 | 64 | 256;

export interface PerChannelQuantizationPolicy {
  schema_version: 1;
  levels: QuantizationLevels;
  curve: 'linear';  // curve-based LUT variants reserved for v2
}

// ── Per-channel entry ─────────────────────────────────────────────────────────

export interface PerChannelEntry {
  /** If false, this channel is physically present in the ink set but the
   *  RIP should output an all-zero plane (channel is not yet separated). */
  enabled: boolean;

  quantization: PerChannelQuantizationPolicy;

  /** Optional per-channel overrides for ED screening params.
   *  Most channels use the global TransformSpec screening params.
   *  Common case: light inks may benefit from lower noise_amount. */
  screening_override?: {
    noise_amount?: number;
    strength?: number;
  };
}

// ── Black-mode rules ──────────────────────────────────────────────────────────

export interface ChannelSetRules {
  /** dual_channel: both PK+MK planes are always emitted simultaneously
   *                (e.g. Epson P9570 where the printer handles switching).
   *  switchable:   exactly one black channel is active at any one time;
   *                the inactive channel must be all-zero.             */
  black_mode: 'dual_channel' | 'switchable';

  /** The channel key(s) that represent black ink in this ink set. */
  black_channels: ChannelKey[];
}

// ── ChannelSetV1 ──────────────────────────────────────────────────────────────

export interface ChannelSetV1 {
  schema_version: 1;

  /** "cs_<uuid>" — stable primary key in efos_channelsets */
  channelset_id: string;

  /** Human display name, e.g. "Epson P9570 PRO12" */
  name: string;

  /** Snake-case printer family identifier, e.g. "epson_p9570".
   *  Used to filter channelsets in the API and to join with ICC profiles. */
  printer_family: string;

  /** Ink set identifier, e.g. "ultrachrome_pro12" */
  ink_set: string;

  /**
   * THE canonical channel ordering.
   *
   * Everything downstream keys off this array:
   *   channel_index = ordered_channels.indexOf(key)
   *   seed derivation = deriveStripSeed({ channel_index, ... })
   *
   * Any reordering produces a new sha256 and is treated as a new ChannelSet.
   */
  ordered_channels: ChannelKey[];

  /** Mutual-exclusivity and black-mode rules */
  rules: ChannelSetRules;

  /** Per-channel quantization + screening policy.
   *  Must have an entry for every key in ordered_channels. */
  per_channel: Record<ChannelKey, PerChannelEntry>;

  created_at: string;
  updated_at: string;
}

// ── Channel index helper ──────────────────────────────────────────────────────

/**
 * Returns the stable channel_index for `key` in `cs.ordered_channels`.
 * Throws if the key is not found — callers should validate before calling.
 */
export function channelIndex(cs: ChannelSetV1, key: ChannelKey): number {
  const idx = cs.ordered_channels.indexOf(key);
  if (idx === -1) {
    throw new Error(
      `ChannelSet "${cs.channelset_id}" does not contain channel "${key}"`,
    );
  }
  return idx;
}
