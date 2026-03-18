import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ciede2000,
  neutralityError,
  trcDeviation,
  percentile,
  rmse,
  computeColorMetrics,
} from '../../dist-app/src/color/de00.js';

// ── Sharma/Wu/Dalal published CIEDE2000 test data ──────────────────────
// Source: "The CIEDE2000 Color-Difference Formula" Table 1
// Each entry: [L1, a1, b1, L2, a2, b2, expected_dE]
const SHARMA_TEST_PAIRS: [number, number, number, number, number, number, number][] = [
  [50.0000, 2.6772, -79.7751, 50.0000, 0.0000, -82.7485, 2.0425],
  [50.0000, 3.1571, -77.2803, 50.0000, 0.0000, -82.7485, 2.8615],
  [50.0000, 2.8361, -74.0200, 50.0000, 0.0000, -82.7485, 3.4412],
  [50.0000, -1.3802, -84.2814, 50.0000, 0.0000, -82.7485, 1.0000],
  [50.0000, -1.1848, -84.8006, 50.0000, 0.0000, -82.7485, 1.0000],
  [50.0000, -0.9009, -85.5211, 50.0000, 0.0000, -82.7485, 1.0000],
  [50.0000, 0.0000, 0.0000, 50.0000, -1.0000, 2.0000, 2.3669],
  [50.0000, -1.0000, 2.0000, 50.0000, 0.0000, 0.0000, 2.3669],
  [50.0000, 2.4900, -0.0010, 50.0000, -2.4900, 0.0009, 7.1792],
  [50.0000, 2.4900, -0.0010, 50.0000, -2.4900, 0.0010, 7.1792],
  [50.0000, 2.4900, -0.0010, 50.0000, -2.4900, 0.0011, 7.2195],
  [50.0000, 2.4900, -0.0010, 50.0000, -2.4900, 0.0012, 7.2195],
  [50.0000, -0.0010, 2.4900, 50.0000, 0.0009, -2.4900, 4.8045],
  [50.0000, -0.0010, 2.4900, 50.0000, 0.0010, -2.4900, 4.8045],
  [50.0000, -0.0010, 2.4900, 50.0000, 0.0011, -2.4900, 4.7461],
  [50.0000, 2.5000, 0.0000, 50.0000, 0.0000, -2.5000, 4.3065],
  [50.0000, 2.5000, 0.0000, 73.0000, 25.0000, -18.0000, 27.1492],
  [50.0000, 2.5000, 0.0000, 61.0000, -5.0000, 29.0000, 22.8977],
  [50.0000, 2.5000, 0.0000, 56.0000, -27.0000, -3.0000, 31.9030],
  [50.0000, 2.5000, 0.0000, 58.0000, 24.0000, 15.0000, 19.4535],
  [50.0000, 2.5000, 0.0000, 50.0000, 3.1736, 0.5854, 1.0000],
  [50.0000, 2.5000, 0.0000, 50.0000, 3.2972, 0.0000, 1.0000],
  [50.0000, 2.5000, 0.0000, 50.0000, 1.8634, 0.5757, 1.0000],
  [50.0000, 2.5000, 0.0000, 50.0000, 3.2592, 0.3350, 1.0000],
  [60.2574, -34.0099, 36.2677, 60.4626, -34.1751, 39.4387, 1.2644],
  [63.0109, -31.0961, -5.8663, 62.8187, -29.7946, -4.0864, 1.2630],
  [61.2901, 3.7196, -5.3901, 61.4292, 2.2480, -4.9620, 1.8731],
  [35.0831, -44.1164, 3.7933, 35.0232, -40.0716, 1.5901, 1.8645],
  [22.7233, 20.0904, -46.6940, 23.0331, 14.9730, -42.5619, 2.0373],
  [36.4612, 47.8580, 18.3852, 36.2715, 50.5065, 21.2231, 1.4146],
  [90.8027, -2.0831, 1.4410, 91.1528, -1.6435, 0.0447, 1.4441],
  [90.9257, -0.5406, -0.9208, 88.6381, -0.8985, -0.7239, 1.5381],
  [6.7747, -0.2908, -2.4247, 5.8714, -0.0985, -2.2286, 0.6377],
  [2.0776, 0.0795, -1.1350, 0.9033, -0.0636, -0.5514, 0.9082],
];

describe('ciede2000()', () => {
  for (let i = 0; i < SHARMA_TEST_PAIRS.length; i++) {
    const [L1, a1, b1, L2, a2, b2, expected] = SHARMA_TEST_PAIRS[i];
    it(`Sharma pair ${i + 1}: ΔE = ${expected}`, () => {
      const result = ciede2000(L1, a1, b1, L2, a2, b2);
      assert.ok(
        Math.abs(result - expected) < 0.0001,
        `Expected ${expected}, got ${result} (diff=${Math.abs(result - expected)})`,
      );
    });
  }

  it('identical colors → 0', () => {
    assert.equal(ciede2000(50, 25, -10, 50, 25, -10), 0);
  });

  it('pure black vs pure black → 0', () => {
    assert.equal(ciede2000(0, 0, 0, 0, 0, 0), 0);
  });
});

describe('neutralityError()', () => {
  it('pure neutral (0,0) → 0', () => {
    assert.equal(neutralityError(0, 0), 0);
  });

  it('a=3, b=4 → 5', () => {
    assert.equal(neutralityError(3, 4), 5);
  });

  it('negative components', () => {
    const r = neutralityError(-1, -1);
    assert.ok(Math.abs(r - Math.SQRT2) < 1e-10);
  });
});

describe('trcDeviation()', () => {
  it('identical L values → 0', () => {
    assert.equal(trcDeviation(50, 50), 0);
  });

  it('deviation = |measured - ref|', () => {
    assert.equal(trcDeviation(52, 50), 2);
    assert.equal(trcDeviation(48, 50), 2);
  });
});

describe('percentile()', () => {
  it('empty array → 0', () => {
    assert.equal(percentile([], 50), 0);
  });

  it('single value returns that value', () => {
    assert.equal(percentile([7], 95), 7);
  });

  it('p0 returns min', () => {
    assert.equal(percentile([10, 20, 30, 40, 50], 0), 10);
  });

  it('p100 returns max', () => {
    assert.equal(percentile([10, 20, 30, 40, 50], 100), 50);
  });

  it('p50 of even-length array uses interpolation', () => {
    const r = percentile([10, 20, 30, 40], 50);
    assert.equal(r, 25);
  });

  it('p95 of 20 values', () => {
    const vals = Array.from({ length: 20 }, (_, i) => i + 1);
    const r = percentile(vals, 95);
    assert.ok(r > 19 && r <= 20, `Got ${r}`);
  });
});

describe('rmse()', () => {
  it('empty array → 0', () => {
    assert.equal(rmse([]), 0);
  });

  it('single value returns absolute', () => {
    assert.equal(rmse([3]), 3);
  });

  it('computes correctly for [1,2,3]', () => {
    const r = rmse([1, 2, 3]);
    const expected = Math.sqrt((1 + 4 + 9) / 3);
    assert.ok(Math.abs(r - expected) < 1e-10);
  });
});

describe('computeColorMetrics()', () => {
  it('computes all metrics from synthetic patches', () => {
    const patches = [
      { ref_L: 50, ref_a: 0, ref_b: 0, meas_L: 51, meas_a: 0.5, meas_b: 0.3, is_neutral: true, is_trc: true },
      { ref_L: 80, ref_a: 0, ref_b: 0, meas_L: 79, meas_a: 0.2, meas_b: 0.1, is_neutral: true, is_trc: true },
      { ref_L: 50, ref_a: 25, ref_b: -10, meas_L: 50.5, meas_a: 25.5, meas_b: -9.5 },
      { ref_L: 30, ref_a: -10, ref_b: 20, meas_L: 31, meas_a: -9, meas_b: 21 },
    ];

    const m = computeColorMetrics(patches);

    assert.ok(m.de00_mean > 0);
    assert.ok(m.de00_p95 >= m.de00_mean);
    assert.ok(m.de00_max >= m.de00_p95);
    assert.ok(m.de00_p99 >= m.de00_p95);
    assert.ok(m.neutral_mean > 0);
    assert.ok(m.neutral_max >= m.neutral_mean);
    assert.ok(m.trc_rmse > 0);
    assert.ok(m.trc_max_deviation >= 0);
  });

  it('returns zeroes for empty patches', () => {
    const m = computeColorMetrics([]);
    assert.equal(m.de00_mean, 0);
    assert.equal(m.de00_max, 0);
    assert.equal(m.neutral_mean, 0);
    assert.equal(m.trc_rmse, 0);
  });

  it('handles patches with no neutral or TRC flags', () => {
    const patches = [
      { ref_L: 50, ref_a: 25, ref_b: -10, meas_L: 50, meas_a: 25, meas_b: -10 },
    ];
    const m = computeColorMetrics(patches);
    assert.equal(m.de00_mean, 0);
    assert.equal(m.neutral_mean, 0);
    assert.equal(m.neutral_max, 0);
    assert.equal(m.trc_rmse, 0);
    assert.equal(m.trc_max_deviation, 0);
  });
});
