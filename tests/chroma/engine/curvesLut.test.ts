import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePoints,
  buildCurveLut16,
  buildIdentityLut16,
  buildSCurveLut16,
  buildPerChannelLuts,
} from '../../../src/chroma/engine/curvesLut.ts';

describe('normalizePoints', () => {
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
      { x: 0.5, y: 0.3 }, // non-monotonic: y decreases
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

describe('buildCurveLut16', () => {
  it('returns identity for diagonal points', () => {
    const lut = buildCurveLut16([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
    assert.equal(lut.length, 65536);
    assert.equal(lut[0], 0);
    assert.equal(lut[65535], 65535);
    assert.equal(lut[32768], 32768);
  });

  it('returns constant for flat curve', () => {
    const lut = buildCurveLut16([{ x: 0, y: 0.5 }, { x: 1, y: 0.5 }]);
    const expected = Math.round(0.5 * 65535);
    assert.equal(lut[0], expected);
    assert.equal(lut[65535], expected);
    assert.equal(lut[32768], expected);
  });

  it('handles single midpoint adjustment', () => {
    const lut = buildCurveLut16([
      { x: 0, y: 0 },
      { x: 0.5, y: 0.7 }, // lift midtones
      { x: 1, y: 1 },
    ]);
    assert.equal(lut[0], 0);
    assert.equal(lut[65535], 65535);
    // Midpoint should be lifted above identity
    assert.ok(lut[32768] > 32768, `midpoint ${lut[32768]} > 32768`);
  });

  it('is deterministic — same input gives same output', () => {
    const pts = [{ x: 0, y: 0 }, { x: 0.3, y: 0.5 }, { x: 0.8, y: 0.9 }, { x: 1, y: 1 }];
    const lut1 = buildCurveLut16(pts);
    const lut2 = buildCurveLut16(pts);
    assert.deepEqual(lut1, lut2);
  });
});

describe('buildIdentityLut16', () => {
  it('maps every value to itself', () => {
    const lut = buildIdentityLut16();
    assert.equal(lut[0], 0);
    assert.equal(lut[100], 100);
    assert.equal(lut[65535], 65535);
  });
});

describe('buildSCurveLut16', () => {
  it('has smoothstep shape — shadows darkened, highlights brightened', () => {
    const lut = buildSCurveLut16();
    // Shadows: below midpoint should be darker than identity
    assert.ok(lut[16384] < 16384, `shadow ${lut[16384]} < 16384`);
    // Highlights: above midpoint should be brighter than identity
    assert.ok(lut[49152] > 49152, `highlight ${lut[49152]} > 49152`);
    // Midpoint: smoothstep(0.5) = 0.5
    assert.equal(lut[32768], Math.round(0.5 * 65535));
  });
});

describe('buildPerChannelLuts', () => {
  it('builds master-only when no per-channel points', () => {
    const luts = buildPerChannelLuts({
      mode: 'custom_points',
      points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.7 }, { x: 1, y: 1 }],
    });
    assert.equal(luts.master.length, 65536);
    assert.equal(luts.r, null);
    assert.equal(luts.g, null);
    assert.equal(luts.b, null);
    // Master midpoint should be lifted
    assert.ok(luts.master[32768] > 32768);
  });

  it('builds per-channel LUTs when r/g/b points provided', () => {
    const luts = buildPerChannelLuts({
      mode: 'custom_points',
      points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], // identity master
      r_points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.8 }, { x: 1, y: 1 }], // lift red
      g_points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.3 }, { x: 1, y: 1 }], // suppress green
    });
    assert.notEqual(luts.r, null);
    assert.notEqual(luts.g, null);
    assert.equal(luts.b, null); // falls back to master
    // Red should be lifted at midpoint
    assert.ok(luts.r![32768] > 32768, `R midpoint ${luts.r![32768]} > identity`);
    // Green should be suppressed at midpoint
    assert.ok(luts.g![32768] < 32768, `G midpoint ${luts.g![32768]} < identity`);
  });

  it('supports nested channels format', () => {
    const luts = buildPerChannelLuts({
      mode: 'rgb',
      channels: {
        r: [{ x: 0, y: 0 }, { x: 0.5, y: 0.9 }, { x: 1, y: 1 }],
        g: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
        b: [{ x: 0, y: 0 }, { x: 0.5, y: 0.2 }, { x: 1, y: 1 }],
      },
    });
    assert.notEqual(luts.r, null);
    assert.notEqual(luts.b, null);
    assert.notEqual(luts.g, null);
  });

  it('handles tuple format [x, y]', () => {
    const luts = buildPerChannelLuts({
      mode: 'custom_points',
      points: [[0, 0], [1, 1]] as Array<[number, number]>,
      r_points: [[0, 0], [0.5, 0.8], [1, 1]] as Array<[number, number]>,
    });
    assert.notEqual(luts.r, null);
    assert.ok(luts.r![32768] > 32768);
  });

  it('returns identity for linear mode', () => {
    const luts = buildPerChannelLuts({ mode: 'linear' });
    assert.equal(luts.master[0], 0);
    assert.equal(luts.master[32768], 32768);
    assert.equal(luts.master[65535], 65535);
  });

  it('returns s_curve for s_curve mode', () => {
    const luts = buildPerChannelLuts({ mode: 's_curve' });
    assert.ok(luts.master[16384] < 16384, 'shadow darkened');
    assert.ok(luts.master[49152] > 49152, 'highlight brightened');
  });
});
