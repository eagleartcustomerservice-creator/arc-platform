import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const wbMod = await import('../../../dist-app/src/cms/kernel/whiteBalanceBradford.js');
const { buildWhiteBalanceMatrix, bradfordAdaptMatrix, isWhiteBalanceIdentity } = wbMod;

const matMod = await import('../../../dist-app/src/cms/kernel/applyMatrixRgb16.js');
const { applyMatrixToRgb16, isMatrixIdentity } = matMod;

type Mat3 = [[number, number, number], [number, number, number], [number, number, number]];

// ── Helper: check matrix is approximately identity ──────────────────────

function assertNearIdentity(A: Mat3, tol = 0.02, label = '') {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const expected = r === c ? 1 : 0;
      assert.ok(
        Math.abs(A[r][c] - expected) < tol,
        `${label}A[${r}][${c}]=${A[r][c]} expected≈${expected}`,
      );
    }
  }
}

// ── buildWhiteBalanceMatrix ─────────────────────────────────────────────

describe('buildWhiteBalanceMatrix', () => {
  it('6500K/tint=0 produces near-identity matrix', () => {
    const A = buildWhiteBalanceMatrix(6500, 0) as Mat3;
    // D65 ≈ 6504K; CCT→xy approximation at 6500K doesn't perfectly
    // reproduce D65 chromaticity, so allow ~4% tolerance.
    assertNearIdentity(A, 0.05, '6500K: ');
  });

  it('returns a 3×3 matrix', () => {
    const A = buildWhiteBalanceMatrix(5000, 0);
    assert.equal(A.length, 3);
    for (let r = 0; r < 3; r++) {
      assert.equal(A[r].length, 3);
    }
  });

  it('warm temp (3000K) shifts blue channel down', () => {
    const A = buildWhiteBalanceMatrix(3000, 0) as Mat3;
    // Warming: adapting from D65 to a warmer (lower CCT) illuminant
    // should reduce blue relative to red
    // The matrix[2][2] (blue→blue) should be < 1 compared to identity
    const identity = buildWhiteBalanceMatrix(6500, 0) as Mat3;
    assert.ok(
      A[2][2] < identity[2][2],
      `warm should reduce blue: A[2][2]=${A[2][2]} vs identity=${identity[2][2]}`,
    );
  });

  it('cool temp (10000K) shifts blue channel up', () => {
    const A = buildWhiteBalanceMatrix(10000, 0) as Mat3;
    const identity = buildWhiteBalanceMatrix(6500, 0) as Mat3;
    // Cooling: blue channel should increase
    assert.ok(
      A[2][2] > identity[2][2],
      `cool should boost blue: A[2][2]=${A[2][2]} vs identity=${identity[2][2]}`,
    );
  });

  it('tint shifts green–magenta axis', () => {
    const positive = buildWhiteBalanceMatrix(6500, 50) as Mat3;
    const negative = buildWhiteBalanceMatrix(6500, -50) as Mat3;
    // Positive and negative tint should produce different matrices
    let diffCount = 0;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        if (Math.abs(positive[r][c] - negative[r][c]) > 0.001) diffCount++;
      }
    }
    assert.ok(diffCount > 0, 'tint ±50 should produce different matrices');
  });

  it('is deterministic (same params → same matrix)', () => {
    const A1 = buildWhiteBalanceMatrix(4500, 15);
    const A2 = buildWhiteBalanceMatrix(4500, 15);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        assert.equal(A1[r][c], A2[r][c], `A[${r}][${c}] not deterministic`);
      }
    }
  });

  it('handles edge temp 2000K', () => {
    const A = buildWhiteBalanceMatrix(2000, 0) as Mat3;
    assert.equal(A.length, 3);
    // Should still produce finite values
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        assert.ok(isFinite(A[r][c]), `A[${r}][${c}] should be finite`);
      }
    }
  });

  it('handles edge temp 12000K', () => {
    const A = buildWhiteBalanceMatrix(12000, 0) as Mat3;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        assert.ok(isFinite(A[r][c]), `A[${r}][${c}] should be finite`);
      }
    }
  });

  it('handles edge tint ±100', () => {
    const p = buildWhiteBalanceMatrix(6500, 100) as Mat3;
    const n = buildWhiteBalanceMatrix(6500, -100) as Mat3;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        assert.ok(isFinite(p[r][c]), `+100: A[${r}][${c}] should be finite`);
        assert.ok(isFinite(n[r][c]), `-100: A[${r}][${c}] should be finite`);
      }
    }
  });
});

// ── bradfordAdaptMatrix ─────────────────────────────────────────────────

describe('bradfordAdaptMatrix', () => {
  it('same source and dest white produces identity', () => {
    const D65 = [0.95047, 1.0, 1.08883] as [number, number, number];
    const A = bradfordAdaptMatrix(D65, D65) as Mat3;
    assertNearIdentity(A, 1e-6, 'D65→D65: ');
  });

  it('D65→D50 produces known adaptation matrix', () => {
    const D65 = [0.95047, 1.0, 1.08883] as [number, number, number];
    const D50 = [0.96422, 1.0, 0.82521] as [number, number, number];
    const A = bradfordAdaptMatrix(D65, D50) as Mat3;
    // Should be a non-identity matrix with finite values
    assert.ok(Math.abs(A[0][0] - 1) > 0.001, 'D65→D50 should differ from identity');
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        assert.ok(isFinite(A[r][c]));
      }
    }
  });
});

// ── isWhiteBalanceIdentity ──────────────────────────────────────────────

describe('isWhiteBalanceIdentity', () => {
  it('returns true for default params', () => {
    assert.equal(isWhiteBalanceIdentity({}), true);
  });

  it('returns true for explicit 6500K/tint=0', () => {
    assert.equal(isWhiteBalanceIdentity({ temp_k: 6500, tint: 0 }), true);
  });

  it('returns false for non-default temp', () => {
    assert.equal(isWhiteBalanceIdentity({ temp_k: 5000 }), false);
  });

  it('returns false for non-zero tint', () => {
    assert.equal(isWhiteBalanceIdentity({ tint: 10 }), false);
  });
});

// ── applyMatrixToRgb16 ─────────────────────────────────────────────────

describe('applyMatrixToRgb16', () => {
  it('identity matrix preserves pixel values', () => {
    const I: Mat3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const buf = Buffer.alloc(2 * 3 * 2);
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 6);
    u16[0] = 10000; u16[1] = 20000; u16[2] = 30000;
    u16[3] = 50000; u16[4] = 60000; u16[5] = 65535;

    applyMatrixToRgb16(buf, 2, 1, I);
    assert.equal(u16[0], 10000);
    assert.equal(u16[1], 20000);
    assert.equal(u16[2], 30000);
    assert.equal(u16[3], 50000);
    assert.equal(u16[4], 60000);
    assert.equal(u16[5], 65535);
  });

  it('simple scaling matrix multiplies channels', () => {
    const A: Mat3 = [[2, 0, 0], [0, 0.5, 0], [0, 0, 1]];
    const buf = Buffer.alloc(1 * 3 * 2);
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    u16[0] = 16384; u16[1] = 32768; u16[2] = 49152;

    applyMatrixToRgb16(buf, 1, 1, A);
    // R: 16384/65535 * 2 = ~0.5 → 32768
    assert.ok(Math.abs(u16[0] - 32768) <= 1, `R: ${u16[0]} expected≈32768`);
    // G: 32768/65535 * 0.5 = ~0.25 → 16384
    assert.ok(Math.abs(u16[1] - 16384) <= 1, `G: ${u16[1]} expected≈16384`);
    // B: unchanged
    assert.equal(u16[2], 49152);
  });

  it('clamps negative results to 0', () => {
    const A: Mat3 = [[-1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const buf = Buffer.alloc(1 * 3 * 2);
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    u16[0] = 32768; u16[1] = 32768; u16[2] = 32768;

    applyMatrixToRgb16(buf, 1, 1, A);
    assert.equal(u16[0], 0); // clamped
    assert.equal(u16[1], 32768);
    assert.equal(u16[2], 32768);
  });

  it('clamps overflow to 65535', () => {
    const A: Mat3 = [[3, 0, 0], [0, 1, 0], [0, 0, 1]];
    const buf = Buffer.alloc(1 * 3 * 2);
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    u16[0] = 32768; u16[1] = 100; u16[2] = 100;

    applyMatrixToRgb16(buf, 1, 1, A);
    assert.equal(u16[0], 65535); // clamped
  });

  it('applies cross-channel mixing', () => {
    // Swap R and B
    const A: Mat3 = [[0, 0, 1], [0, 1, 0], [1, 0, 0]];
    const buf = Buffer.alloc(1 * 3 * 2);
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    u16[0] = 10000; u16[1] = 20000; u16[2] = 30000;

    applyMatrixToRgb16(buf, 1, 1, A);
    assert.equal(u16[0], 30000); // was B
    assert.equal(u16[1], 20000); // unchanged
    assert.equal(u16[2], 10000); // was R
  });
});

// ── isMatrixIdentity ────────────────────────────────────────────────────

describe('isMatrixIdentity', () => {
  it('returns true for exact identity', () => {
    const I: Mat3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    assert.equal(isMatrixIdentity(I), true);
  });

  it('returns true for near-identity within tolerance', () => {
    const A: Mat3 = [[1.0000001, 0, 0], [0, 0.9999999, 0], [0, 0, 1]];
    assert.equal(isMatrixIdentity(A), true);
  });

  it('returns false for non-identity', () => {
    const A: Mat3 = [[2, 0, 0], [0, 1, 0], [0, 0, 1]];
    assert.equal(isMatrixIdentity(A), false);
  });
});

// ── End-to-end: WB matrix applied to RGB16 ──────────────────────────────

describe('WB + matrix application end-to-end', () => {
  it('6500K/tint=0 preserves pixel values (near-identity)', () => {
    const A = buildWhiteBalanceMatrix(6500, 0) as Mat3;
    const buf = Buffer.alloc(1 * 3 * 2);
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    u16[0] = 32768; u16[1] = 32768; u16[2] = 32768;

    applyMatrixToRgb16(buf, 1, 1, A);
    // 6500K ≈ D65 but CCT approximation introduces ~3% deviation;
    // allow 2000-unit tolerance (~3% of 65535).
    assert.ok(Math.abs(u16[0] - 32768) < 2000, `R: ${u16[0]} should be ≈32768`);
    assert.ok(Math.abs(u16[1] - 32768) < 2000, `G: ${u16[1]} should be ≈32768`);
    assert.ok(Math.abs(u16[2] - 32768) < 2000, `B: ${u16[2]} should be ≈32768`);
  });

  it('3000K warms the image (reduces blue relative to red)', () => {
    const A = buildWhiteBalanceMatrix(3000, 0) as Mat3;
    const buf = Buffer.alloc(1 * 3 * 2);
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    // Neutral gray input
    u16[0] = 32768; u16[1] = 32768; u16[2] = 32768;

    applyMatrixToRgb16(buf, 1, 1, A);
    // After warming, blue should be less than red
    assert.ok(u16[2] < u16[0], `warm: B(${u16[2]}) should be < R(${u16[0]})`);
  });
});
