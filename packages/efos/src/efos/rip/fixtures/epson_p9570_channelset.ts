/**
 * Epson P9570 PRO12 — Canonical ChannelSet fixture
 *
 * Ink set: UltraChrome PRO12
 * Channels: C, LC, M, LM, Y, GY, LGY, O, G, V, PK, MK  (12 inks)
 *
 * Canonical ordering follows the physical head layout (left-to-right on the
 * printhead assembly), which is the standard Epson documented channel order.
 *
 * Black mode: dual_channel
 *   The P9570 PRO12 physically switches between PK (Photo Black) and MK
 *   (Matte Black) — both channels are in the ordered list but only one is
 *   active per media type.  The placeholder separation sets both to K; the
 *   job operator must zero the inactive black plane in the final RIP.
 *
 * Quantization (initial, conservative):
 *   C / M / Y         : 8 levels  (solid gamut inks)
 *   LC / LM / LGY     : 16 levels (light inks → smoother highlight gradation)
 *   GY                : 8 levels
 *   PK / MK           : 8 levels
 *   O / G / V         : 8 levels, DISABLED (extended gamut — no separation yet)
 *
 * This fixture is the seed record inserted at startup / migration time via the
 * POST /v1/efos/rip/channelsets endpoint.
 */

import type { ChannelSetV1 } from '../channelset_types.js';

/** Stable fixture ID — must match the DB row created by the seed script. */
export const EPSON_P9570_CHANNELSET_ID = 'cs_epson_p9570_pro12_v1';

export const EPSON_P9570_CHANNELSET: ChannelSetV1 = {
  schema_version: 1,

  channelset_id:  EPSON_P9570_CHANNELSET_ID,
  name:           'Epson P9570 PRO12',
  printer_family: 'epson_p9570',
  ink_set:        'ultrachrome_pro12',

  // Canonical channel order — index in this array = channel_index in RIP seed
  ordered_channels: ['C', 'LC', 'M', 'LM', 'Y', 'GY', 'LGY', 'O', 'G', 'V', 'PK', 'MK'],

  rules: {
    black_mode:     'dual_channel',
    black_channels: ['PK', 'MK'],
  },

  per_channel: {
    C: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8,  curve: 'linear' },
    },
    LC: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 16, curve: 'linear' },
      screening_override: { noise_amount: 0.02 },  // light inks: subtle noise reduction
    },
    M: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8,  curve: 'linear' },
    },
    LM: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 16, curve: 'linear' },
      screening_override: { noise_amount: 0.02 },
    },
    Y: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8,  curve: 'linear' },
    },
    GY: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8,  curve: 'linear' },
    },
    LGY: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 16, curve: 'linear' },
      screening_override: { noise_amount: 0.02 },
    },
    // Extended gamut inks — disabled until ICC-based separation is implemented
    O: {
      enabled:      false,
      quantization: { schema_version: 1, levels: 8,  curve: 'linear' },
    },
    G: {
      enabled:      false,
      quantization: { schema_version: 1, levels: 8,  curve: 'linear' },
    },
    V: {
      enabled:      false,
      quantization: { schema_version: 1, levels: 8,  curve: 'linear' },
    },
    PK: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8,  curve: 'linear' },
    },
    MK: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8,  curve: 'linear' },
    },
  },

  created_at: '2026-02-24T00:00:00.000Z',
  updated_at: '2026-02-24T00:00:00.000Z',
};
