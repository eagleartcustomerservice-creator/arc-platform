/**
 * Canon imagePROGRAF PRO — Canonical ChannelSet fixture
 *
 * Ink set: LUCIA PRO II
 * Channels: MBK, BK, C, M, Y, PC, PM, R, GY, PGY, CO, B  (12 inks)
 *
 * Canonical ordering follows Canon's documented printhead assembly layout.
 * Confirm channel order against Canon PPD/spec when hardware is available.
 *
 * Black mode: switchable
 *   Canon PRO physically activates either MBK (Matte Black) or BK (Photo
 *   Black) per media type — only one is active at a time.  In direct-
 *   separation mode the RIP must zero the inactive black plane.
 *
 * Quantization (initial, conservative):
 *   C / M / Y / GY      : 8 levels  (solid gamut inks)
 *   PC / PM / PGY        : 16 levels (light inks → smoother highlight gradation)
 *   MBK / BK             : 8 levels
 *   R / CO / B           : 8 levels, DISABLED (extended gamut + clear coat — no separation yet)
 *
 * This fixture is the seed record inserted at startup / migration time via the
 * POST /v1/efos/rip/channelsets endpoint.
 */

import type { ChannelSetV1 } from '../channelset_types.js';

/** Stable fixture ID — must match the DB row created by the seed script. */
export const CANON_PRO_CHANNELSET_ID = 'cs_canon_pro_lucia_pro2_v1';

export const CANON_PRO_CHANNELSET: ChannelSetV1 = {
  schema_version: 1,

  channelset_id:  CANON_PRO_CHANNELSET_ID,
  name:           'Canon imagePROGRAF PRO LUCIA PRO II',
  printer_family: 'canon_prograf_pro',
  ink_set:        'lucia_pro_ii',

  ordered_channels: ['MBK', 'BK', 'C', 'M', 'Y', 'PC', 'PM', 'R', 'GY', 'PGY', 'CO', 'B'],

  rules: {
    black_mode: 'switchable',
    black_channels: ['MBK', 'BK'],
  },

  per_channel: {
    MBK: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    BK: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    C: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    M: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    Y: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    PC: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 16, curve: 'linear' },
      screening_override: { noise_amount: 0.02 },
    },
    PM: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 16, curve: 'linear' },
      screening_override: { noise_amount: 0.02 },
    },
    R: {
      enabled:      false,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    GY: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    PGY: {
      enabled:      true,
      quantization: { schema_version: 1, levels: 16, curve: 'linear' },
      screening_override: { noise_amount: 0.02 },
    },
    CO: {
      enabled:      false,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
    B: {
      enabled:      false,
      quantization: { schema_version: 1, levels: 8, curve: 'linear' },
    },
  },

  created_at: '2026-03-17T00:00:00.000Z',
  updated_at: '2026-03-17T00:00:00.000Z',
};
