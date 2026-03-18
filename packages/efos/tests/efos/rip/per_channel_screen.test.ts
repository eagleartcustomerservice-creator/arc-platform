/**
 * Per-Channel Screening + Line-Buffer — Determinism Tests
 *
 * Validates:
 *   1.  screenPerChannelED: per-channel u8 outputs are deterministic
 *   2.  screenPerChannelED: per-channel u8 checksums match stored sha256
 *   3.  1bpp packing: packed output is deterministic
 *   4.  1bpp packing: packed checksum matches computed sha256
 *   5.  1bpp packing: only binary planes (levels=2) are packed
 *   6.  unpack1bpp(pack1bpp(u8)) round-trips losslessly
 *   7.  Different channel_index → different strip seeds (per-channel isolation)
 *   8.  ditherEDNLevelLineBuf is bit-identical to ditherErrorDiffusionNLevel
 *   9.  Line-buffer is deterministic independently
 *  10.  Linebuf handles FS (maxDy=1) and Stucki/JJN (maxDy=2) kernels
 *  11.  pack1bpp throws on size mismatch
 *  12.  screenPerChannelED throws on missing edRuntime for a channel
 *  13.  buildQuantizationRuntime: LUT correctness for N=2,4,8 levels
 *  14.  nearestViaLutIndex clamps out-of-range inputs
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  buildQuantizationRuntime,
  nearestViaLutIndex,
} from '../../src/efos/rip/quantization_levels.js';
import {
  ditherErrorDiffusionNLevel,
} from '../../src/efos/rip/dither_error_diffusion_nlevel.js';
import {
  ditherEDNLevelLineBuf,
} from '../../src/efos/rip/dither_error_diffusion_nlevel_linebuf.js';
import {
  sha256U8,
} from '../../src/efos/rip/strip_checksums.js';
import {
  pack1bpp,
  unpack1bpp,
} from '../../src/efos/rip/pack_bits.js';
import {
  screenPerChannelED,
} from '../../src/efos/rip/per_channel_screen.js';
import { edWeights } from '../../src/efos/rip/ed_kernels.js';
import { deriveStripSeed } from '../../src/efos/rip/screening_seed.js';

// ── Helpers ────────────────────────────────────────────────────────────────

function sha256(buf: Uint8Array): string {
  return createHash('sha256').update(buf).digest('hex');
}

/**
 * Synthetic gradient plane with a bias offset so different channels
 * produce different pixel distributions.
 */
function makePlane(w: number, h: number, bias: number): Float32Array {
  const a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) {
    const v = ((i % w) / Math.max(w - 1, 1)) * 0.7 + bias;
    a[i] = Math.max(0, Math.min(1, v));
  }
  return a;
}

function makeTestInput(w: number, h: number): Float32Array {
  const a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = x / (w - 1 || 1);
      const gy = y / (h - 1 || 1);
      const v  = 0.6 * gx + 0.4 * gy + 0.05 * Math.sin((x + y) * 0.2);
      a[y * w + x] = Math.max(0, Math.min(1, v));
    }
  }
  return a;
}

/** Build an EdRuntimeN with given kernel and quantization spec. */
function makeRtN(kernel: 'floyd_steinberg' | 'cortex_judice_ninke' | 'stucki' | 'atkinson', levels: number) {
  return {
    kernel,
    serpentine:    true,
    strength:      1.0,
    noise_enabled: true,
    noise_amount:  0.03,
    edge_handling: 'clamp' as const,
    weights:       edWeights(kernel),
    quant:         buildQuantizationRuntime({ schema_version: 1, levels, curve: 'linear' }),
  };
}

// ── 1. screenPerChannelED determinism ──────────────────────────────────────

describe('screenPerChannelED u8 determinism', () => {
  const w = 128, h = 32;
  const planes = [
    { key: 'K', data: makePlane(w, h, 0.0) },
    { key: 'C', data: makePlane(w, h, 0.1) },
    { key: 'M', data: makePlane(w, h, 0.2) },
    { key: 'Y', data: makePlane(w, h, 0.3) },
  ];
  const edRtByChannel = {
    K: makeRtN('floyd_steinberg', 2),  // binary
    C: makeRtN('floyd_steinberg', 8),  // 8-level
    M: makeRtN('stucki', 4),           // 4-level
    Y: makeRtN('atkinson', 2),         // binary
  };
  const args = {
    planes, w, h, edRuntimeByChannel: edRtByChannel,
    seed_base: 42, strip_index: 0,
    seed_salt: 'efos_rip@0.1.0|screening@v1|error_diffusion',
    params_sha256: 'cafebabe'.padEnd(64, '0'),
    pack_1bpp: true,
  };

  it('1. same inputs → same u8 checksums', () => {
    const a = screenPerChannelED(args);
    const b = screenPerChannelED(args);
    assert.deepStrictEqual(
      a.planes_u8.map(p => p.sha256),
      b.planes_u8.map(p => p.sha256),
    );
  });

  it('2. u8 stored sha256 matches computed sha256', () => {
    const result = screenPerChannelED(args);
    for (const p of result.planes_u8) {
      assert.strictEqual(p.sha256, sha256(p.data), `channel ${p.key}`);
    }
  });

  it('2b. u8_sha256_map matches planes_u8 sha256', () => {
    const result = screenPerChannelED(args);
    for (const p of result.planes_u8) {
      assert.strictEqual(result.u8_sha256_map[p.key], p.sha256);
    }
  });
});

// ── 3-5. 1bpp packing determinism ─────────────────────────────────────────

describe('1bpp packing determinism', () => {
  const w = 128, h = 32;
  const planes = [
    { key: 'K', data: makePlane(w, h, 0.0) },
    { key: 'C', data: makePlane(w, h, 0.1) },
  ];
  const edRtByChannel = {
    K: makeRtN('floyd_steinberg', 2),  // binary → will be packed
    C: makeRtN('floyd_steinberg', 8),  // 8-level → NOT packed
  };
  const args = {
    planes, w, h, edRuntimeByChannel: edRtByChannel,
    seed_base: 123, strip_index: 7,
    seed_salt: 'efos_rip@0.1.0|screening@v1|error_diffusion',
    params_sha256: 'deadbeef'.padEnd(64, '0'),
    pack_1bpp: true,
  };

  it('3. same inputs → same packed checksums', () => {
    const a = screenPerChannelED(args);
    const b = screenPerChannelED(args);
    assert.deepStrictEqual(
      a.planes_packed?.map(p => p.sha256),
      b.planes_packed?.map(p => p.sha256),
    );
  });

  it('4. packed stored sha256 matches computed sha256', () => {
    const result = screenPerChannelED(args);
    for (const p of result.planes_packed ?? []) {
      assert.strictEqual(p.sha256, sha256(p.packed), `channel ${p.key}`);
    }
  });

  it('5a. K (binary) is packed, C (8-level) is not', () => {
    const result = screenPerChannelED(args);
    const keys   = (result.planes_packed ?? []).map(p => p.key);
    assert.ok(keys.includes('K'), 'K should be packed');
    assert.ok(!keys.includes('C'), 'C should NOT be packed (levels=8)');
  });

  it('5b. pack_1bpp=false → planes_packed is undefined', () => {
    const result = screenPerChannelED({ ...args, pack_1bpp: false });
    assert.strictEqual(result.planes_packed, undefined);
  });

  it('5c. packed_format is "1bpp" when binary planes packed', () => {
    const result = screenPerChannelED(args);
    assert.strictEqual(result.packed_format, '1bpp');
    assert.strictEqual(result.packed_row_bytes, Math.ceil(w / 8));
  });
});

// ── 6. unpack1bpp round-trip ──────────────────────────────────────────────

describe('pack1bpp / unpack1bpp round-trip', () => {
  it('6. unpack(pack(u8)) is lossless for binary input', () => {
    const w = 64, h = 16;
    const quant2 = buildQuantizationRuntime({ schema_version: 1, levels: 2, curve: 'linear' });
    const rt = makeRtN('floyd_steinberg', 2);
    const input = makeTestInput(w, h);
    const u8 = ditherErrorDiffusionNLevel(input, w, h, rt, 999);

    const packed    = pack1bpp(u8, w, h);
    const unpacked  = unpack1bpp(packed, w, h);

    // Every pixel must survive the round-trip exactly
    for (let i = 0; i < u8.length; i++) {
      assert.strictEqual(unpacked[i], u8[i], `pixel ${i} mismatch after round-trip`);
    }
  });

  it('6b. pack1bpp output size is ceil(w/8) * h', () => {
    const w = 100, h = 10;
    const rt = makeRtN('floyd_steinberg', 2);
    const u8 = ditherErrorDiffusionNLevel(makeTestInput(w, h), w, h, rt, 1);
    const packed = pack1bpp(u8, w, h);
    assert.strictEqual(packed.length, Math.ceil(w / 8) * h);
  });

  it('6c. pack1bpp throws on size mismatch', () => {
    assert.throws(
      () => pack1bpp(new Uint8Array(100), 20, 10),
      /size mismatch/,
    );
  });
});

// ── 7. Per-channel seed isolation ────────────────────────────────────────

describe('per-channel seed isolation', () => {
  it('7. different channel_index → different seeds', () => {
    const args = { seed_base: 42, strip_index: 5, seed_salt: 'test@v1', params_sha256: '0'.repeat(64) };

    const seed0 = deriveStripSeed({ ...args, channel_index: 0, seed_salt: `${args.seed_salt}|${args.params_sha256}|ch:C` });
    const seed1 = deriveStripSeed({ ...args, channel_index: 1, seed_salt: `${args.seed_salt}|${args.params_sha256}|ch:M` });
    const seed2 = deriveStripSeed({ ...args, channel_index: 2, seed_salt: `${args.seed_salt}|${args.params_sha256}|ch:Y` });

    assert.notStrictEqual(seed0, seed1);
    assert.notStrictEqual(seed1, seed2);
    assert.notStrictEqual(seed0, seed2);
  });

  it('7b. same channel, different strip_index → different seeds', () => {
    const args = { seed_base: 42, seed_salt: 'test@v1|000...000|ch:K', channel_index: 0 };
    const s1 = deriveStripSeed({ ...args, strip_index: 0 });
    const s2 = deriveStripSeed({ ...args, strip_index: 1 });
    assert.notStrictEqual(s1, s2);
  });
});

// ── 8. Linebuf bit-identical to fullbuf ───────────────────────────────────

describe('ditherEDNLevelLineBuf bit-identical to ditherErrorDiffusionNLevel', () => {
  const cases: Array<{ label: string; kernel: any; levels: number; w: number; h: number }> = [
    { label: 'FS binary 64x32',          kernel: 'floyd_steinberg',     levels: 2, w: 64,  h: 32  },
    { label: 'FS 8-level 128x64',        kernel: 'floyd_steinberg',     levels: 8, w: 128, h: 64  },
    { label: 'Stucki binary 64x32',      kernel: 'stucki',              levels: 2, w: 64,  h: 32  },
    { label: 'Atkinson 4-level 32x16',   kernel: 'atkinson',            levels: 4, w: 32,  h: 16  },
    { label: 'JJN binary 48x24',         kernel: 'cortex_judice_ninke', levels: 2, w: 48,  h: 24  },
  ];

  for (const c of cases) {
    it(`8. ${c.label}`, () => {
      const rt    = makeRtN(c.kernel, c.levels);
      const input = makeTestInput(c.w, c.h);
      const seed  = 1234567;

      const full = ditherErrorDiffusionNLevel(input, c.w, c.h, rt, seed);
      const line = ditherEDNLevelLineBuf(input, c.w, c.h, rt, seed);

      assert.strictEqual(
        sha256(full), sha256(line),
        `${c.label}: fullbuf and linebuf produced different output`,
      );
    });
  }

  it('8b. noise-disabled fullbuf === linebuf', () => {
    const rt = { ...makeRtN('floyd_steinberg', 2), noise_enabled: false, noise_amount: 0 };
    const input = makeTestInput(96, 48);
    const seed = 42;
    const full = ditherErrorDiffusionNLevel(input, 96, 48, rt, seed);
    const line = ditherEDNLevelLineBuf(input, 96, 48, rt, seed);
    assert.strictEqual(sha256(full), sha256(line));
  });
});

// ── 9. Linebuf independent determinism ───────────────────────────────────

describe('ditherEDNLevelLineBuf determinism', () => {
  it('9. same inputs → same output (linebuf)', () => {
    const rt    = makeRtN('floyd_steinberg', 2);
    const input = makeTestInput(128, 64);
    const a = ditherEDNLevelLineBuf(input, 128, 64, rt, 777);
    const b = ditherEDNLevelLineBuf(input, 128, 64, rt, 777);
    assert.strictEqual(sha256(a), sha256(b));
  });

  it('9b. different seed → different output (linebuf, noise enabled)', () => {
    const rt    = makeRtN('floyd_steinberg', 2);
    const input = makeTestInput(64, 32);
    const a = ditherEDNLevelLineBuf(input, 64, 32, rt, 100);
    const b = ditherEDNLevelLineBuf(input, 64, 32, rt, 101);
    assert.notStrictEqual(sha256(a), sha256(b));
  });

  it('9c. throws on size mismatch', () => {
    const rt = makeRtN('floyd_steinberg', 2);
    assert.throws(
      () => ditherEDNLevelLineBuf(new Float32Array(100), 20, 10, rt, 1),
      /size mismatch/,
    );
  });

  it('9d. throws on maxDy > 2', () => {
    const rt = {
      ...makeRtN('floyd_steinberg', 2),
      weights: [{ dx: 1, dy: 0, w: 0.5 }, { dx: 0, dy: 3, w: 0.5 }],  // dy=3
    };
    assert.throws(
      () => ditherEDNLevelLineBuf(makeTestInput(16, 16), 16, 16, rt, 1),
      /maxDy/,
    );
  });
});

// ── 10. Linebuf handles both FS and Stucki/JJN ────────────────────────────

describe('linebuf handles all standard kernels', () => {
  for (const kernel of ['floyd_steinberg', 'cortex_judice_ninke', 'stucki', 'atkinson'] as const) {
    it(`10. ${kernel} linebuf produces valid u8 output`, () => {
      const rt    = makeRtN(kernel, 2);
      const w = 32, h = 32;
      const out = ditherEDNLevelLineBuf(makeTestInput(w, h), w, h, rt, 42);
      assert.strictEqual(out.length, w * h);
      for (let i = 0; i < out.length; i++) {
        assert.ok(out[i] === 0 || out[i] === 255, `pixel ${i} = ${out[i]} not binary`);
      }
    });
  }
});

// ── 11. screenPerChannelED throws on missing runtime ──────────────────────

describe('screenPerChannelED error handling', () => {
  it('12. throws if edRuntime is missing for a channel', () => {
    const w = 16, h = 8;
    assert.throws(
      () => screenPerChannelED({
        planes: [{ key: 'X', data: makePlane(w, h, 0.5) }],
        w, h,
        edRuntimeByChannel: {}, // missing 'X'
        seed_base: 1, strip_index: 0,
        seed_salt: 'test', params_sha256: '0'.repeat(64),
      }),
      /no edRuntime configured for channel "X"/,
    );
  });
});

// ── 13. buildQuantizationRuntime LUT correctness ──────────────────────────

describe('buildQuantizationRuntime', () => {
  it('13a. 2 levels: LUT maps [0..0.5) → 0, [0.5..1] → 1', () => {
    const rt = buildQuantizationRuntime({ schema_version: 1, levels: 2, curve: 'linear' });
    // v=0.0 → level 0 (index 0)
    assert.strictEqual(nearestViaLutIndex(0.0,  rt.lutU16ToIndex), 0);
    // v=0.49 → level 0
    assert.strictEqual(nearestViaLutIndex(0.49, rt.lutU16ToIndex), 0);
    // v=0.5 → level 1 (rounds to 1)
    assert.strictEqual(nearestViaLutIndex(0.5,  rt.lutU16ToIndex), 1);
    // v=1.0 → level 1
    assert.strictEqual(nearestViaLutIndex(1.0,  rt.lutU16ToIndex), 1);
  });

  it('13b. 4 levels: levelValuesF32 = [0, 0.333, 0.666, 1]', () => {
    const rt = buildQuantizationRuntime({ schema_version: 1, levels: 4, curve: 'linear' });
    assert.strictEqual(rt.levels, 4);
    assert.ok(Math.abs(rt.levelValuesF32[0] - 0) < 1e-6);
    assert.ok(Math.abs(rt.levelValuesF32[1] - 1/3) < 1e-6);
    assert.ok(Math.abs(rt.levelValuesF32[2] - 2/3) < 1e-6);
    assert.ok(Math.abs(rt.levelValuesF32[3] - 1) < 1e-6);
  });

  it('13c. 8 levels: levelValuesU8 maps evenly to 0..255', () => {
    const rt = buildQuantizationRuntime({ schema_version: 1, levels: 8, curve: 'linear' });
    assert.strictEqual(rt.levelValuesU8[0], 0);
    assert.strictEqual(rt.levelValuesU8[7], 255);
    // All values must be non-decreasing
    for (let i = 1; i < 8; i++) {
      assert.ok(rt.levelValuesU8[i] >= rt.levelValuesU8[i-1], `U8 level ${i} < level ${i-1}`);
    }
  });

  it('13d. LUT size is 65536', () => {
    const rt = buildQuantizationRuntime({ schema_version: 1, levels: 4, curve: 'linear' });
    assert.strictEqual(rt.lutU16ToIndex.length, 65536);
  });

  it('13e. throws for levels < 2 or > 256', () => {
    assert.throws(() => buildQuantizationRuntime({ schema_version: 1, levels: 1, curve: 'linear' }), /levels/);
    assert.throws(() => buildQuantizationRuntime({ schema_version: 1, levels: 257, curve: 'linear' }), /levels/);
  });
});

// ── 14. nearestViaLutIndex clamps ────────────────────────────────────────

describe('nearestViaLutIndex edge cases', () => {
  it('14. clamps negative and > 1 input without crash', () => {
    const rt  = buildQuantizationRuntime({ schema_version: 1, levels: 2, curve: 'linear' });
    const lut = rt.lutU16ToIndex;
    assert.ok(nearestViaLutIndex(-0.5, lut) === 0 || nearestViaLutIndex(-0.5, lut) === 1);
    assert.ok(nearestViaLutIndex(1.5,  lut) === 0 || nearestViaLutIndex(1.5,  lut) === 1);
  });
});
