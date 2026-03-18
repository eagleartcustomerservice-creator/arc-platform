import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePoints,
  buildCurveLut16Pchip,
  buildCurveLut16Linear,
  buildCurveLut16,
  buildIdentityLut16,
  buildPerChannelLuts,
  applyCurvesLutToRgb16,
} from '../../../src/cms/kernel/curvesLutPchip.ts';

// ── normalizePoints ─────────────────────────────────────────────────────

describe('CMS kernel curvesLutPchip — normalizePoints', () => {
  it('returns identity for empty input', () => {
    const pts = normalizePoints([]);
    assert.equal(pts.length, 2);
    assert.deepEqual(pts[0], { x: 0, y: 0 });
    assert.deepEqual(pts[1], { x: 1, y: 1 });
  });

  it('forces x=0 and x=1 endpoints', () => {
    const pts = normalizePoints([{ x: 0.3, y: 0.4 }, { x: 0.7, y: 0.8 }]);
    assert.equal(pts[0].x, 0);
    assert.equal(pts[pts.length - 1].x, 1);
  });

  it('sorts by x ascending', () => {
    const pts = normalizePoints([{ x: 0.8, y: 0.9 }, { x: 0.2, y: 0.3 }]);
    for (let i = 1; i < pts.length; i++) {
      assert.ok(pts[i].x >= pts[i - 1].x, `pts[${i}].x >= pts[${i - 1}].x`);
    }
  });

  it('enforces monotonic non-decreasing y', () => {
    const pts = normalizePoints([
      { x: 0, y: 0.5 },
      { x: 0.5, y: 0.3 },
      { x: 1, y: 0.8 },
    ]);
    for (let i = 1; i < pts.length; i++) {
      assert.ok(pts[i].y >= pts[i - 1].y, `y monotonic at index ${i}`);
    }
  });

  it('collapses duplicate x values', () => {
    const pts = normalizePoints([
      { x: 0.5, y: 0.3 },
      { x: 0.5, y: 0.6 },
    ]);
    const xValues = pts.map((p) => p.x);
    const unique = new Set(xValues);
    assert.equal(unique.size, xValues.length, 'no duplicate x values');
  });

  it('clamps x and y to [0,1]', () => {
    const pts = normalizePoints([{ x: -0.5, y: -0.2 }, { x: 1.5, y: 2.0 }]);
    for (const pt of pts) {
      assert.ok(pt.x >= 0 && pt.x <= 1, `x=${pt.x} in [0,1]`);
      assert.ok(pt.y >= 0 && pt.y <= 1, `y=${pt.y} in [0,1]`);
    }
  });
});

// ── buildCurveLut16Pchip ────────────────────────────────────────────────

describe('CMS kernel curvesLutPchip — buildCurveLut16Pchip', () => {
  it('returns identity for diagonal 2-point input', () => {
    const lut = buildCurveLut16Pchip([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    assert.equal(lut.length, 65536);
    assert.equal(lut[0], 0);
    assert.equal(lut[65535], 65535);
    assert.equal(lut[32768], 32768);
  });

  it('returns constant for flat curve', () => {
    const lut = buildCurveLut16Pchip([{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }]);
    const expected = Math.round(0.5 * 65535);
    assert.equal(lut[0], expected);
    assert.equal(lut[65535], expected);
  });

  it('lifts midtones with midpoint adjustment', () => {
    const lut = buildCurveLut16Pchip([
      { x: 0, y: 0 },
      { x: 0.5, y: 0.7 },
      { x: 1, y: 1 },
    ]);
    assert.equal(lut[0], 0);
    assert.equal(lut[65535], 65535);
    assert.ok(lut[32768] > 32768, `midpoint ${lut[32768]} > 32768`);
  });

  it('is deterministic', () => {
    const pts = [{ x: 0, y: 0 }, { x: 0.3, y: 0.5 }, { x: 0.8, y: 0.9 }, { x: 1, y: 1 }];
    const lut1 = buildCurveLut16Pchip(pts);
    const lut2 = buildCurveLut16Pchip(pts);
    assert.deepEqual(lut1, lut2);
  });

  it('produces smooth output (no kinks)', () => {
    const lut = buildCurveLut16Pchip([
      { x: 0, y: 0 },
      { x: 0.25, y: 0.3 },
      { x: 0.5, y: 0.7 },
      { x: 0.75, y: 0.85 },
      { x: 1, y: 1 },
    ]);
    // Check that consecutive LUT values don't jump by more than ~200
    // (PCHIP should be smooth; linear would have sharper jumps at control points)
    let maxDiff = 0;
    for (let i = 1; i < 65536; i++) {
      const diff = Math.abs(lut[i] - lut[i - 1]);
      if (diff > maxDiff) maxDiff = diff;
    }
    assert.ok(maxDiff < 200, `max consecutive diff ${maxDiff} < 200 (smooth)`);
  });
});

// ── buildCurveLut16Linear ───────────────────────────────────────────────

describe('CMS kernel curvesLutPchip — buildCurveLut16Linear', () => {
  it('returns identity for diagonal', () => {
    const lut = buildCurveLut16Linear([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    assert.equal(lut[0], 0);
    assert.equal(lut[32768], 32768);
    assert.equal(lut[65535], 65535);
  });

  it('handles midpoint lift (piecewise linear)', () => {
    const lut = buildCurveLut16Linear([
      { x: 0, y: 0 },
      { x: 0.5, y: 0.7 },
      { x: 1, y: 1 },
    ]);
    assert.equal(lut[0], 0);
    assert.equal(lut[65535], 65535);
    assert.ok(lut[32768] > 32768, 'midpoint lifted');
  });
});

// ── buildCurveLut16 default ─────────────────────────────────────────────

describe('CMS kernel curvesLutPchip — default export', () => {
  it('buildCurveLut16 is aliased to buildCurveLut16Pchip', () => {
    assert.equal(buildCurveLut16, buildCurveLut16Pchip);
  });
});

// ── buildIdentityLut16 ─────────────────────────────────────────────────

describe('CMS kernel curvesLutPchip — buildIdentityLut16', () => {
  it('maps every value to itself', () => {
    const lut = buildIdentityLut16();
    assert.equal(lut[0], 0);
    assert.equal(lut[100], 100);
    assert.equal(lut[65535], 65535);
  });
});

// ── buildPerChannelLuts ─────────────────────────────────────────────────

describe('CMS kernel curvesLutPchip — buildPerChannelLuts', () => {
  it('builds master-only when no per-channel points', () => {
    const luts = buildPerChannelLuts({
      mode: 'custom_points',
      points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.7 }, { x: 1, y: 1 }],
    });
    assert.equal(luts.master.length, 65536);
    assert.equal(luts.r, null);
    assert.equal(luts.g, null);
    assert.equal(luts.b, null);
    assert.ok(luts.master[32768] > 32768);
  });

  it('builds per-channel LUTs when r/g/b points provided', () => {
    const luts = buildPerChannelLuts({
      mode: 'custom_points',
      points: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
      r_points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.8 }, { x: 1, y: 1 }],
      g_points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.3 }, { x: 1, y: 1 }],
    });
    assert.notEqual(luts.r, null);
    assert.notEqual(luts.g, null);
    assert.equal(luts.b, null);
    assert.ok(luts.r![32768] > 32768, `R lifted`);
    assert.ok(luts.g![32768] < 32768, `G suppressed`);
  });

  it('version=v1 forces linear interpolation', () => {
    const lutV1 = buildPerChannelLuts({
      points: [{ x: 0, y: 0 }, { x: 0.3, y: 0.5 }, { x: 0.8, y: 0.9 }, { x: 1, y: 1 }],
      version: 'v1',
    });
    const lutLinear = buildPerChannelLuts({
      points: [{ x: 0, y: 0 }, { x: 0.3, y: 0.5 }, { x: 0.8, y: 0.9 }, { x: 1, y: 1 }],
      interpolation: 'linear',
    });
    assert.deepEqual(lutV1.master, lutLinear.master, 'v1 matches explicit linear');
  });

  it('version=v2 forces pchip interpolation', () => {
    const lutV2 = buildPerChannelLuts({
      points: [{ x: 0, y: 0 }, { x: 0.3, y: 0.5 }, { x: 0.8, y: 0.9 }, { x: 1, y: 1 }],
      version: 'v2',
    });
    const lutPchip = buildPerChannelLuts({
      points: [{ x: 0, y: 0 }, { x: 0.3, y: 0.5 }, { x: 0.8, y: 0.9 }, { x: 1, y: 1 }],
      interpolation: 'pchip',
    });
    assert.deepEqual(lutV2.master, lutPchip.master, 'v2 matches explicit pchip');
  });

  it('v1 and v2 produce different LUTs for non-trivial curves', () => {
    const pts = [{ x: 0, y: 0 }, { x: 0.3, y: 0.5 }, { x: 0.8, y: 0.9 }, { x: 1, y: 1 }];
    const lutV1 = buildPerChannelLuts({ points: pts, version: 'v1' });
    const lutV2 = buildPerChannelLuts({ points: pts, version: 'v2' });
    // PCHIP and linear should differ at midpoints for 4+ point curves
    let differ = false;
    for (let i = 0; i < 65536; i++) {
      if (lutV1.master[i] !== lutV2.master[i]) { differ = true; break; }
    }
    assert.ok(differ, 'v1 (linear) and v2 (pchip) produce different LUTs');
  });

  it('returns identity for mode=linear', () => {
    const luts = buildPerChannelLuts({ mode: 'linear' });
    assert.equal(luts.master[0], 0);
    assert.equal(luts.master[32768], 32768);
    assert.equal(luts.master[65535], 65535);
  });

  it('handles tuple format [x, y]', () => {
    const luts = buildPerChannelLuts({
      points: [[0, 0], [1, 1]] as Array<[number, number]>,
      r_points: [[0, 0], [0.5, 0.8], [1, 1]] as Array<[number, number]>,
    });
    assert.notEqual(luts.r, null);
    assert.ok(luts.r![32768] > 32768);
  });
});

// ── applyCurvesLutToRgb16 ───────────────────────────────────────────────

describe('CMS kernel curvesLutPchip — applyCurvesLutToRgb16', () => {
  it('applies identity LUT without changing pixels', () => {
    const w = 2, h = 2;
    const buf = Buffer.alloc(w * h * 3 * 2); // 4 pixels × 3 channels × 2 bytes
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);

    // Set known pixel values
    u16[0] = 1000;  u16[1] = 2000;  u16[2] = 3000;   // pixel 0
    u16[3] = 10000; u16[4] = 20000; u16[5] = 30000;   // pixel 1
    u16[6] = 40000; u16[7] = 50000; u16[8] = 60000;   // pixel 2
    u16[9] = 0;     u16[10] = 32768; u16[11] = 65535;  // pixel 3

    const luts = { master: buildIdentityLut16(), r: null, g: null, b: null };
    applyCurvesLutToRgb16(buf, w, h, luts);

    assert.equal(u16[0], 1000);
    assert.equal(u16[4], 20000);
    assert.equal(u16[11], 65535);
  });

  it('applies per-channel LUTs correctly', () => {
    const w = 1, h = 1;
    const buf = Buffer.alloc(w * h * 3 * 2);
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
    u16[0] = 32768; u16[1] = 32768; u16[2] = 32768; // mid-gray

    // R channel: lift midpoint, G: suppress, B: identity
    const luts = buildPerChannelLuts({
      points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], // identity master
      r_points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.8 }, { x: 1, y: 1 }],
      g_points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.3 }, { x: 1, y: 1 }],
    });

    applyCurvesLutToRgb16(buf, w, h, luts);

    assert.ok(u16[0] > 32768, `R lifted: ${u16[0]}`);
    assert.ok(u16[1] < 32768, `G suppressed: ${u16[1]}`);
    assert.equal(u16[2], 32768, 'B unchanged (identity master)');
  });
});

// ── Versioning parity with engine kernel ────────────────────────────────

describe('CMS kernel curvesLutPchip — parity with engine kernel', () => {
  it('PCHIP output matches engine curvesLut for same input', async () => {
    // Import the engine version
    const engine = await import('../../../src/chroma/engine/curvesLut.ts');

    const pts = [{ x: 0, y: 0 }, { x: 0.25, y: 0.35 }, { x: 0.75, y: 0.9 }, { x: 1, y: 1 }];

    const cmsLut = buildCurveLut16Pchip(pts);
    const engineLut = engine.buildCurveLut16Pchip(pts);

    assert.deepEqual(cmsLut, engineLut, 'CMS kernel and engine kernel produce identical PCHIP LUTs');
  });

  it('linear output matches engine curvesLut for same input', async () => {
    const engine = await import('../../../src/chroma/engine/curvesLut.ts');

    const pts = [{ x: 0, y: 0 }, { x: 0.5, y: 0.7 }, { x: 1, y: 1 }];

    const cmsLut = buildCurveLut16Linear(pts);
    const engineLut = engine.buildCurveLut16Linear(pts);

    assert.deepEqual(cmsLut, engineLut, 'CMS kernel and engine kernel produce identical linear LUTs');
  });
});
