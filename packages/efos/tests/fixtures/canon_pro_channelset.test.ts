import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CANON_PRO_CHANNELSET,
  CANON_PRO_CHANNELSET_ID,
} from '../../src/efos/rip/fixtures/canon_pro_channelset.ts';

describe('Canon PRO LUCIA PRO II channelset fixture', () => {
  it('has stable fixture ID', () => {
    assert.equal(CANON_PRO_CHANNELSET.channelset_id, CANON_PRO_CHANNELSET_ID);
    assert.equal(CANON_PRO_CHANNELSET_ID, 'cs_canon_pro_lucia_pro2_v1');
  });

  it('has 12 ordered channels', () => {
    assert.equal(CANON_PRO_CHANNELSET.ordered_channels.length, 12);
  });

  it('has unique channel IDs', () => {
    const channels = CANON_PRO_CHANNELSET.ordered_channels;
    assert.equal(new Set(channels).size, channels.length);
  });

  it('every ordered channel has a per_channel entry', () => {
    for (const ch of CANON_PRO_CHANNELSET.ordered_channels) {
      assert.ok(
        CANON_PRO_CHANNELSET.per_channel[ch],
        `missing per_channel entry for "${ch}"`,
      );
    }
  });

  it('black mode is switchable with MBK and BK', () => {
    assert.equal(CANON_PRO_CHANNELSET.rules.black_mode, 'switchable');
    assert.deepEqual(CANON_PRO_CHANNELSET.rules.black_channels, ['MBK', 'BK']);
  });

  it('light inks have 16-level quantization', () => {
    for (const ch of ['PC', 'PM', 'PGY'] as const) {
      assert.equal(
        CANON_PRO_CHANNELSET.per_channel[ch].quantization.levels, 16,
        `${ch} should have 16 levels`,
      );
    }
  });

  it('extended gamut + CO channels are disabled', () => {
    for (const ch of ['R', 'CO', 'B'] as const) {
      assert.equal(
        CANON_PRO_CHANNELSET.per_channel[ch].enabled, false,
        `${ch} should be disabled`,
      );
    }
  });

  it('standard color channels are enabled', () => {
    for (const ch of ['MBK', 'BK', 'C', 'M', 'Y', 'GY'] as const) {
      assert.equal(
        CANON_PRO_CHANNELSET.per_channel[ch].enabled, true,
        `${ch} should be enabled`,
      );
    }
  });

  it('uses schema_version 1', () => {
    assert.equal(CANON_PRO_CHANNELSET.schema_version, 1);
  });

  it('uses fixed timestamps for deterministic hashing', () => {
    assert.equal(CANON_PRO_CHANNELSET.created_at, '2026-03-17T00:00:00.000Z');
    assert.equal(CANON_PRO_CHANNELSET.updated_at, '2026-03-17T00:00:00.000Z');
  });

  it('identifies printer family and ink set', () => {
    assert.equal(CANON_PRO_CHANNELSET.printer_family, 'canon_prograf_pro');
    assert.equal(CANON_PRO_CHANNELSET.ink_set, 'lucia_pro_ii');
  });
});
