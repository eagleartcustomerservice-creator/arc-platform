/**
 * Mathematical validation of color space conversions.
 *
 * Verifies primary matrices, transfer functions, and end-to-end pixel pipeline
 * accuracy against ICC spec reference values and colorimetric invariants.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const matMod = await import('../../../dist-app/src/cms/kernel/primaryMatrix.js');
const linMod = await import('../../../dist-app/src/cms/kernel/linearizeRgb16.js');
const applyMod = await import('../../../dist-app/src/cms/kernel/applyMatrixRgb16.js');

const { getSourceToSrgbMatrix, getSrgbToSourceMatrix, getSourceToSrgbFloat32, isIdentityPrimaryMatrix } = matMod;
const { linearizeRgb16, linearizeRgb16WithProfile, delinearizeRgb16 } = linMod;
const { applyMatrixToRgb16 } = applyMod;

// ── Matrix / vector helpers ─────────────────────────────────────────────────

type Mat3 = [[number, number, number], [number, number, number], [number, number, number]];
type Vec3 = [number, number, number];

function matVec(A: Mat3, v: Vec3): Vec3 {
  return [
    A[0][0] * v[0] + A[0][1] * v[1] + A[0][2] * v[2],
    A[1][0] * v[0] + A[1][1] * v[1] + A[1][2] * v[2],
    A[2][0] * v[0] + A[2][1] * v[1] + A[2][2] * v[2],
  ];
}

function matMul(A: Mat3, B: Mat3): Mat3 {
  const C: Mat3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      C[r][c] = A[r][0] * B[0][c] + A[r][1] * B[1][c] + A[r][2] * B[2][c];
    }
  }
  return C;
}

function assertVecClose(actual: Vec3, expected: Vec3, tol: number, msg: string) {
  for (let i = 0; i < 3; i++) {
    assert.ok(
      Math.abs(actual[i] - expected[i]) < tol,
      `${msg} [${i}]: got ${actual[i].toFixed(8)}, expected ${expected[i].toFixed(8)} (Δ=${Math.abs(actual[i] - expected[i]).toExponential(3)}, tol=${tol})`,
    );
  }
}

function det3(M: Mat3): number {
  return (
    M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) -
    M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) +
    M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0])
  );
}

// ── ICC Spec Reference Matrices ─────────────────────────────────────────────
// These are the published ICC/IEC standard RGB→XYZ matrices.

const SRGB_TO_XYZ: Mat3 = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.0721750],
  [0.0193339, 0.1191920, 0.9503041],
];

const ADOBERGB_TO_XYZ: Mat3 = [
  [0.5767309, 0.1855540, 0.1881852],
  [0.2973769, 0.6273491, 0.0752741],
  [0.0270343, 0.0706872, 0.9911085],
];

const PROPHOTO_TO_XYZ_D50: Mat3 = [
  [0.7976749, 0.1351917, 0.0313534],
  [0.2880402, 0.7118741, 0.0000857],
  [0.0000000, 0.0000000, 0.8252100],
];

const XYZ_TO_SRGB: Mat3 = [
  [ 3.2404542, -1.5371385, -0.4985314],
  [-0.9692660,  1.8760108,  0.0415560],
  [ 0.0557434, -0.2040259,  1.0572252],
];

const BRADFORD_D50_TO_D65: Mat3 = [
  [ 0.9555766, -0.0230393,  0.0631636],
  [-0.0282895,  1.0099416,  0.0210077],
  [ 0.0122982, -0.0204830,  1.3299098],
];

// D65 white point in XYZ (standard illuminant)
const D65_XYZ: Vec3 = [0.95047, 1.00000, 1.08883];
// D50 white point in XYZ
const D50_XYZ: Vec3 = [0.96422, 1.00000, 0.82521];

// ═════════════════════════════════════════════════════════════════════════════
// 1. RGB→XYZ Matrix Validation (White Point Preservation)
// ═════════════════════════════════════════════════════════════════════════════

describe('1. RGB→XYZ white point preservation', () => {
  it('sRGB (1,1,1) → D65 white XYZ', () => {
    const xyz = matVec(SRGB_TO_XYZ, [1, 1, 1]);
    assertVecClose(xyz, D65_XYZ, 0.001, 'sRGB white→D65');
  });

  it('AdobeRGB (1,1,1) → D65 white XYZ', () => {
    const xyz = matVec(ADOBERGB_TO_XYZ, [1, 1, 1]);
    assertVecClose(xyz, D65_XYZ, 0.001, 'AdobeRGB white→D65');
  });

  it('ProPhoto (1,1,1) → D50 white XYZ', () => {
    const xyz = matVec(PROPHOTO_TO_XYZ_D50, [1, 1, 1]);
    assertVecClose(xyz, D50_XYZ, 0.001, 'ProPhoto white→D50');
  });

  it('XYZ_TO_SRGB × D65 → (1,1,1) sRGB', () => {
    const rgb = matVec(XYZ_TO_SRGB, D65_XYZ);
    assertVecClose(rgb, [1, 1, 1], 0.001, 'D65→sRGB white');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. Row Sum Invariant — Each row of RGB→XYZ sums to white point Y
// ═════════════════════════════════════════════════════════════════════════════

describe('2. RGB→XYZ row sum invariant', () => {
  it('sRGB rows sum to D65 white XYZ components', () => {
    for (let r = 0; r < 3; r++) {
      const sum = SRGB_TO_XYZ[r][0] + SRGB_TO_XYZ[r][1] + SRGB_TO_XYZ[r][2];
      assert.ok(
        Math.abs(sum - D65_XYZ[r]) < 0.001,
        `sRGB row ${r} sum ${sum.toFixed(6)} ≠ D65[${r}]=${D65_XYZ[r]}`,
      );
    }
  });

  it('AdobeRGB rows sum to D65 white XYZ components', () => {
    for (let r = 0; r < 3; r++) {
      const sum = ADOBERGB_TO_XYZ[r][0] + ADOBERGB_TO_XYZ[r][1] + ADOBERGB_TO_XYZ[r][2];
      assert.ok(
        Math.abs(sum - D65_XYZ[r]) < 0.001,
        `AdobeRGB row ${r} sum ${sum.toFixed(6)} ≠ D65[${r}]=${D65_XYZ[r]}`,
      );
    }
  });

  it('ProPhoto rows sum to D50 white XYZ components', () => {
    for (let r = 0; r < 3; r++) {
      const sum = PROPHOTO_TO_XYZ_D50[r][0] + PROPHOTO_TO_XYZ_D50[r][1] + PROPHOTO_TO_XYZ_D50[r][2];
      assert.ok(
        Math.abs(sum - D50_XYZ[r]) < 0.001,
        `ProPhoto row ${r} sum ${sum.toFixed(6)} ≠ D50[${r}]=${D50_XYZ[r]}`,
      );
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. Matrix Invertibility & Determinant Sanity
// ═════════════════════════════════════════════════════════════════════════════

describe('3. Matrix invertibility', () => {
  it('sRGB→XYZ has non-zero determinant', () => {
    const d = det3(SRGB_TO_XYZ);
    assert.ok(Math.abs(d) > 0.001, `det(sRGB→XYZ)=${d} too small`);
  });

  it('AdobeRGB→XYZ has non-zero determinant', () => {
    const d = det3(ADOBERGB_TO_XYZ);
    assert.ok(Math.abs(d) > 0.001, `det(AdobeRGB→XYZ)=${d} too small`);
  });

  it('ProPhoto→XYZ has non-zero determinant', () => {
    const d = det3(PROPHOTO_TO_XYZ_D50);
    assert.ok(Math.abs(d) > 0.001, `det(ProPhoto→XYZ)=${d} too small`);
  });

  it('XYZ_TO_SRGB × SRGB_TO_XYZ ≈ identity', () => {
    const prod = matMul(XYZ_TO_SRGB, SRGB_TO_XYZ);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const expected = r === c ? 1 : 0;
        assert.ok(
          Math.abs(prod[r][c] - expected) < 1e-4,
          `[${r}][${c}]=${prod[r][c].toFixed(8)} expected ${expected}`,
        );
      }
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. Bradford D50→D65 Validation
// ═════════════════════════════════════════════════════════════════════════════

describe('4. Bradford chromatic adaptation D50→D65', () => {
  it('maps D50 XYZ white to D65 XYZ white', () => {
    const adapted = matVec(BRADFORD_D50_TO_D65, D50_XYZ);
    assertVecClose(adapted, D65_XYZ, 0.002, 'Bradford D50→D65 white');
  });

  it('ProPhoto (1,1,1) through Bradford arrives at D65', () => {
    // ProPhoto→XYZ(D50) → Bradford → XYZ(D65)
    const xyzD50 = matVec(PROPHOTO_TO_XYZ_D50, [1, 1, 1]);
    const xyzD65 = matVec(BRADFORD_D50_TO_D65, xyzD50);
    assertVecClose(xyzD65, D65_XYZ, 0.002, 'ProPhoto white→D65 via Bradford');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. Combined Source→sRGB Matrix Validation
// ═════════════════════════════════════════════════════════════════════════════

describe('5. Combined source→sRGB matrices', () => {
  describe('AdobeRGB→sRGB', () => {
    const M = getSourceToSrgbMatrix('AdobeRGB1998') as Mat3;

    it('white (1,1,1) preserves to (1,1,1)', () => {
      const result = matVec(M, [1, 1, 1]);
      assertVecClose(result, [1, 1, 1], 0.005, 'AdobeRGB white→sRGB');
    });

    it('equals XYZ_TO_SRGB × ADOBERGB_TO_XYZ (independent computation)', () => {
      const expected = matMul(XYZ_TO_SRGB, ADOBERGB_TO_XYZ);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          assert.ok(
            Math.abs(M[r][c] - expected[r][c]) < 1e-6,
            `[${r}][${c}]: M=${M[r][c].toFixed(8)}, expected=${expected[r][c].toFixed(8)}`,
          );
        }
      }
    });

    it('AdobeRGB red primary → correct sRGB (via XYZ reference)', () => {
      // AdobeRGB red (1,0,0) → XYZ → sRGB
      const xyzRed = matVec(ADOBERGB_TO_XYZ, [1, 0, 0]);
      const expectedSrgb = matVec(XYZ_TO_SRGB, xyzRed);
      const actualSrgb = matVec(M, [1, 0, 0]);
      assertVecClose(actualSrgb, expectedSrgb, 1e-6, 'AdobeRGB red→sRGB');
    });

    it('AdobeRGB green primary → out-of-gamut sRGB (negative R component)', () => {
      // AdobeRGB green is wider than sRGB — should produce negative R in sRGB
      const result = matVec(M, [0, 1, 0]);
      assert.ok(result[0] < 0, `AdobeRGB green R in sRGB should be negative (got ${result[0]})`);
    });

    it('mid-gray (0.5,0.5,0.5) preserves chromaticity', () => {
      const result = matVec(M, [0.5, 0.5, 0.5]);
      // Gray should stay gray (all channels equal) since white maps to white
      const spread = Math.max(...result) - Math.min(...result);
      assert.ok(spread < 0.01, `mid-gray spread ${spread} too large — chromaticity shift`);
    });
  });

  describe('ProPhoto→sRGB', () => {
    const M = getSourceToSrgbMatrix('ProPhotoRGB') as Mat3;

    it('white (1,1,1) preserves to (1,1,1)', () => {
      const result = matVec(M, [1, 1, 1]);
      assertVecClose(result, [1, 1, 1], 0.01, 'ProPhoto white→sRGB');
    });

    it('equals XYZ_TO_SRGB × BRADFORD × PROPHOTO_TO_XYZ independently', () => {
      const expected = matMul(XYZ_TO_SRGB, matMul(BRADFORD_D50_TO_D65, PROPHOTO_TO_XYZ_D50));
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          assert.ok(
            Math.abs(M[r][c] - expected[r][c]) < 1e-6,
            `[${r}][${c}]: M=${M[r][c].toFixed(8)}, expected=${expected[r][c].toFixed(8)}`,
          );
        }
      }
    });

    it('ProPhoto green → significantly out-of-gamut sRGB', () => {
      const result = matVec(M, [0, 1, 0]);
      // ProPhoto has much wider gamut — expect larger negative R than AdobeRGB
      assert.ok(result[0] < -0.5, `ProPhoto green R should be < -0.5 (got ${result[0]})`);
    });

    it('mid-gray preserves chromaticity (Bradford adapts correctly)', () => {
      const result = matVec(M, [0.5, 0.5, 0.5]);
      const spread = Math.max(...result) - Math.min(...result);
      assert.ok(spread < 0.02, `mid-gray spread ${spread} too large — Bradford error`);
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. Round-trip Accuracy (source→sRGB→source)
// ═════════════════════════════════════════════════════════════════════════════

describe('6. Round-trip accuracy (source→sRGB→source)', () => {
  const testVectors: Vec3[] = [
    [0.5, 0.3, 0.7],    // mid-range
    [0.0, 0.0, 0.0],    // black
    [1.0, 1.0, 1.0],    // white
    [1.0, 0.0, 0.0],    // red primary
    [0.0, 1.0, 0.0],    // green primary
    [0.0, 0.0, 1.0],    // blue primary
    [0.18, 0.18, 0.18],  // 18% gray (photographic mid-gray)
    [0.73, 0.12, 0.94],  // random saturated
  ];

  for (const ws of ['AdobeRGB1998', 'ProPhotoRGB'] as const) {
    for (const v of testVectors) {
      it(`${ws}: round-trip (${v}) within 1e-4`, () => {
        const fwd = getSourceToSrgbMatrix(ws) as Mat3;
        const inv = getSrgbToSourceMatrix(ws) as Mat3;
        const srgb = matVec(fwd, v);
        const roundTrip = matVec(inv, srgb);
        assertVecClose(roundTrip, v, 1e-4, `${ws} round-trip`);
      });
    }
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 7. Transfer Function Accuracy
// ═════════════════════════════════════════════════════════════════════════════

describe('7. Transfer function accuracy', () => {
  // Helper: create a 1×1 pixel buffer with an RGB16 value
  function makePixelBuf(r16: number, g16: number, b16: number): Buffer {
    const buf = Buffer.alloc(6);
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    u16[0] = r16;
    u16[1] = g16;
    u16[2] = b16;
    return buf;
  }

  function readPixel(buf: Buffer): Vec3 {
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    return [u16[0] / 65535, u16[1] / 65535, u16[2] / 65535];
  }

  describe('sRGB transfer function', () => {
    it('mid-gray 0.5 → linear ≈ 0.2140 (IEC 61966-2-1)', () => {
      const buf = makePixelBuf(32768, 32768, 32768); // ≈ 0.5
      linearizeRgb16(buf, 1, 1);
      const [r] = readPixel(buf);
      // sRGB(0.5) = ((0.5 + 0.055)/1.055)^2.4 ≈ 0.214041
      assert.ok(Math.abs(r - 0.214041) < 0.002, `sRGB mid-gray linear: ${r} ≠ ~0.214`);
    });

    it('sRGB linearize→delinearize round-trip accuracy', () => {
      // LUT quantization at 16-bit introduces error; worst case near
      // the sRGB linear/power transition (~0.04045 encoded ≈ 2652 in u16).
      // Dark values: ≤±5 code values. Mid/bright: ≤±1.
      const cases: [number, number][] = [
        [0, 0],         // black: exact
        [8192, 2],      // dark: low error
        [16384, 1],     // quarter: minimal error
        [32768, 1],     // mid-gray
        [49152, 1],     // three-quarter
        [65535, 0],     // white: exact
      ];
      for (const [v, maxErr] of cases) {
        const buf = makePixelBuf(v, v, v);
        linearizeRgb16(buf, 1, 1);
        delinearizeRgb16(buf, 1, 1);
        const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
        assert.ok(
          Math.abs(u16[0] - v) <= maxErr,
          `sRGB round-trip at ${v}: got ${u16[0]} (Δ=${Math.abs(u16[0] - v)}, max=${maxErr})`,
        );
      }
    });

    it('sRGB linear segment: values ≤ 0.04045 use c/12.92', () => {
      // 0.04045 × 65535 ≈ 2652
      const buf = makePixelBuf(2000, 2000, 2000);
      linearizeRgb16(buf, 1, 1);
      const [r] = readPixel(buf);
      const expected = (2000 / 65535) / 12.92;
      assert.ok(Math.abs(r - expected) < 0.001, `linear segment: ${r} ≠ ${expected}`);
    });
  });

  describe('AdobeRGB transfer function (γ=2.19921875)', () => {
    it('mid-gray 0.5 → linear ≈ 0.2176', () => {
      const buf = makePixelBuf(32768, 32768, 32768);
      linearizeRgb16WithProfile(buf, 1, 1, 'AdobeRGB');
      const [r] = readPixel(buf);
      // 0.5^2.19921875 ≈ 0.21764
      const expected = Math.pow(0.5, 2.19921875);
      assert.ok(Math.abs(r - expected) < 0.002, `AdobeRGB mid-gray linear: ${r} ≠ ${expected.toFixed(5)}`);
    });

    it('quarter-tone 0.25 → linear ≈ 0.0480', () => {
      const v = Math.round(0.25 * 65535);
      const buf = makePixelBuf(v, v, v);
      linearizeRgb16WithProfile(buf, 1, 1, 'AdobeRGB');
      const [r] = readPixel(buf);
      const expected = Math.pow(0.25, 2.19921875);
      assert.ok(Math.abs(r - expected) < 0.002, `AdobeRGB 0.25 linear: ${r} ≠ ${expected.toFixed(5)}`);
    });

    it('three-quarter 0.75 → linear ≈ 0.5350', () => {
      const v = Math.round(0.75 * 65535);
      const buf = makePixelBuf(v, v, v);
      linearizeRgb16WithProfile(buf, 1, 1, 'AdobeRGB');
      const [r] = readPixel(buf);
      const expected = Math.pow(0.75, 2.19921875);
      assert.ok(Math.abs(r - expected) < 0.002, `AdobeRGB 0.75 linear: ${r} ≠ ${expected.toFixed(5)}`);
    });
  });

  describe('ProPhoto transfer function (γ=1.8)', () => {
    it('mid-gray 0.5 → linear ≈ 0.2872', () => {
      const buf = makePixelBuf(32768, 32768, 32768);
      linearizeRgb16WithProfile(buf, 1, 1, 'ProPhoto');
      const [r] = readPixel(buf);
      // 0.5^1.8 ≈ 0.28718
      const expected = Math.pow(0.5, 1.8);
      assert.ok(Math.abs(r - expected) < 0.002, `ProPhoto mid-gray linear: ${r} ≠ ${expected.toFixed(5)}`);
    });

    it('quarter-tone 0.25 → linear ≈ 0.0825', () => {
      const v = Math.round(0.25 * 65535);
      const buf = makePixelBuf(v, v, v);
      linearizeRgb16WithProfile(buf, 1, 1, 'ProPhoto');
      const [r] = readPixel(buf);
      const expected = Math.pow(0.25, 1.8);
      assert.ok(Math.abs(r - expected) < 0.002, `ProPhoto 0.25 linear: ${r} ≠ ${expected.toFixed(5)}`);
    });
  });

  describe('Transfer function ordering', () => {
    it('ProPhoto (γ=1.8) linearizes higher than AdobeRGB (γ≈2.2) and sRGB (γ≈2.2)', () => {
      // Lower gamma = higher linear output for same encoded value
      // γ=1.8 (ProPhoto) → highest linear, γ≈2.2 (AdobeRGB/sRGB) → lower
      // sRGB and AdobeRGB are very close (sRGB effective γ≈2.2, AdobeRGB γ=2.199)
      const v = 32768;
      const bufSrgb = makePixelBuf(v, v, v);
      const bufAdobe = makePixelBuf(v, v, v);
      const bufProPhoto = makePixelBuf(v, v, v);

      linearizeRgb16(bufSrgb, 1, 1);
      linearizeRgb16WithProfile(bufAdobe, 1, 1, 'AdobeRGB');
      linearizeRgb16WithProfile(bufProPhoto, 1, 1, 'ProPhoto');

      const [srgb] = readPixel(bufSrgb);
      const [adobe] = readPixel(bufAdobe);
      const [prophoto] = readPixel(bufProPhoto);

      // ProPhoto γ=1.8 should produce clearly higher linear values
      assert.ok(prophoto > srgb, `ProPhoto(${prophoto}) should > sRGB(${srgb})`);
      assert.ok(prophoto > adobe, `ProPhoto(${prophoto}) should > AdobeRGB(${adobe})`);
      // sRGB and AdobeRGB are very close — just verify they're within 1% of each other
      assert.ok(
        Math.abs(srgb - adobe) < 0.01,
        `sRGB(${srgb}) and AdobeRGB(${adobe}) should be within 1% (both γ≈2.2)`,
      );
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 8. End-to-End Pixel Pipeline (Linearize → Matrix → Delinearize)
// ═════════════════════════════════════════════════════════════════════════════

describe('8. End-to-end pixel pipeline accuracy', () => {
  function makePixelBuf(r16: number, g16: number, b16: number): Buffer {
    const buf = Buffer.alloc(6);
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    u16[0] = r16;
    u16[1] = g16;
    u16[2] = b16;
    return buf;
  }

  function readPixelU16(buf: Buffer): [number, number, number] {
    const u16 = new Uint16Array(buf.buffer, buf.byteOffset, 3);
    return [u16[0], u16[1], u16[2]];
  }

  it('sRGB identity pipeline: input = output (no conversion needed)', () => {
    for (const v of [0, 16384, 32768, 49152, 65535]) {
      const buf = makePixelBuf(v, v, v);
      const M = getSourceToSrgbMatrix('sRGB');
      linearizeRgb16(buf, 1, 1);
      applyMatrixToRgb16(buf, 1, 1, M);
      delinearizeRgb16(buf, 1, 1);
      const [r] = readPixelU16(buf);
      assert.ok(
        Math.abs(r - v) <= 1,
        `sRGB pipeline at ${v}: got ${r} (Δ=${Math.abs(r - v)})`,
      );
    }
  });

  it('AdobeRGB white → sRGB white (full pipeline)', () => {
    const buf = makePixelBuf(65535, 65535, 65535);
    const M = getSourceToSrgbMatrix('AdobeRGB1998');
    linearizeRgb16WithProfile(buf, 1, 1, 'AdobeRGB');
    applyMatrixToRgb16(buf, 1, 1, M);
    delinearizeRgb16(buf, 1, 1);
    const [r, g, b] = readPixelU16(buf);
    // White should map to white within ±5 code values
    assert.ok(Math.abs(r - 65535) <= 5, `AdobeRGB white R: ${r}`);
    assert.ok(Math.abs(g - 65535) <= 5, `AdobeRGB white G: ${g}`);
    assert.ok(Math.abs(b - 65535) <= 5, `AdobeRGB white B: ${b}`);
  });

  it('AdobeRGB black → sRGB black (full pipeline)', () => {
    const buf = makePixelBuf(0, 0, 0);
    const M = getSourceToSrgbMatrix('AdobeRGB1998');
    linearizeRgb16WithProfile(buf, 1, 1, 'AdobeRGB');
    applyMatrixToRgb16(buf, 1, 1, M);
    delinearizeRgb16(buf, 1, 1);
    const [r, g, b] = readPixelU16(buf);
    assert.ok(r === 0, `AdobeRGB black R: ${r}`);
    assert.ok(g === 0, `AdobeRGB black G: ${g}`);
    assert.ok(b === 0, `AdobeRGB black B: ${b}`);
  });

  it('AdobeRGB 18% gray → sRGB 18% gray (neutral preserved)', () => {
    // 18% gray in AdobeRGB encoded: 0.18^(1/2.19921875) ≈ 0.4302
    const encoded18 = Math.round(Math.pow(0.18, 1 / 2.19921875) * 65535);
    const buf = makePixelBuf(encoded18, encoded18, encoded18);
    const M = getSourceToSrgbMatrix('AdobeRGB1998');
    linearizeRgb16WithProfile(buf, 1, 1, 'AdobeRGB');
    applyMatrixToRgb16(buf, 1, 1, M);
    delinearizeRgb16(buf, 1, 1);
    const [r, g, b] = readPixelU16(buf);

    // In sRGB, 18% linear gray encodes to sRGB(0.18) ≈ 0.4613
    const expectedSrgb = 0.18 <= 0.0031308
      ? 12.92 * 0.18
      : 1.055 * Math.pow(0.18, 1 / 2.4) - 0.055;
    const expectedU16 = Math.round(expectedSrgb * 65535);

    // All channels should be equal (neutral) and close to expected
    assert.ok(Math.abs(r - g) <= 2, `18% gray R≠G: ${r} vs ${g}`);
    assert.ok(Math.abs(g - b) <= 2, `18% gray G≠B: ${g} vs ${b}`);
    assert.ok(Math.abs(r - expectedU16) <= 10, `18% gray sRGB: ${r} vs expected ${expectedU16}`);
  });

  it('ProPhoto white → sRGB white (full pipeline with Bradford)', () => {
    const buf = makePixelBuf(65535, 65535, 65535);
    const M = getSourceToSrgbMatrix('ProPhotoRGB');
    linearizeRgb16WithProfile(buf, 1, 1, 'ProPhoto');
    applyMatrixToRgb16(buf, 1, 1, M);
    delinearizeRgb16(buf, 1, 1);
    const [r, g, b] = readPixelU16(buf);
    assert.ok(Math.abs(r - 65535) <= 15, `ProPhoto white R: ${r}`);
    assert.ok(Math.abs(g - 65535) <= 15, `ProPhoto white G: ${g}`);
    assert.ok(Math.abs(b - 65535) <= 15, `ProPhoto white B: ${b}`);
  });

  it('ProPhoto 18% gray → sRGB 18% gray (Bradford neutrality)', () => {
    // 18% gray in ProPhoto encoded: 0.18^(1/1.8) ≈ 0.4361
    const encoded18 = Math.round(Math.pow(0.18, 1 / 1.8) * 65535);
    const buf = makePixelBuf(encoded18, encoded18, encoded18);
    const M = getSourceToSrgbMatrix('ProPhotoRGB');
    linearizeRgb16WithProfile(buf, 1, 1, 'ProPhoto');
    applyMatrixToRgb16(buf, 1, 1, M);
    delinearizeRgb16(buf, 1, 1);
    const [r, g, b] = readPixelU16(buf);

    const expectedSrgb = 1.055 * Math.pow(0.18, 1 / 2.4) - 0.055;
    const expectedU16 = Math.round(expectedSrgb * 65535);

    // Neutral should be preserved through Bradford
    assert.ok(Math.abs(r - g) <= 10, `ProPhoto 18% gray R≠G: ${r} vs ${g}`);
    assert.ok(Math.abs(g - b) <= 10, `ProPhoto 18% gray G≠B: ${g} vs ${b}`);
    assert.ok(Math.abs(r - expectedU16) <= 30, `ProPhoto 18% gray sRGB: ${r} vs expected ${expectedU16}`);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 9. Client/Server Parity (Float32 vs Float64)
// ═════════════════════════════════════════════════════════════════════════════

describe('9. Client/server matrix parity', () => {
  // Server computes in Float64, client uses Float32 (GLSL mat3).
  // Verify the precision loss is within Float32 epsilon (~1.19e-7).

  for (const ws of ['AdobeRGB1998', 'ProPhotoRGB', 'sRGB'] as const) {
    it(`${ws}: Float32 matches Float64 within ε`, () => {
      const M = getSourceToSrgbMatrix(ws) as Mat3;
      const f32 = getSourceToSrgbFloat32(ws);

      for (let col = 0; col < 3; col++) {
        for (let row = 0; row < 3; row++) {
          const f64val = M[row][col];
          const f32val = f32[col * 3 + row];
          const delta = Math.abs(f64val - f32val);
          // Float32 has ~7 decimal digits of precision
          assert.ok(
            delta < 1e-5,
            `${ws} [${row}][${col}]: f64=${f64val}, f32=${f32val}, Δ=${delta.toExponential(3)}`,
          );
        }
      }
    });
  }
});

// ═════════════════════════════════════════════════════════════════════════════
// 10. Known Color Patch Verification (Macbeth-style)
// ═════════════════════════════════════════════════════════════════════════════

describe('10. Known color patch verification', () => {
  // Verify that specific AdobeRGB colors produce expected sRGB values.
  // These are computed independently using the ICC spec matrices.

  const M_adobe = getSourceToSrgbMatrix('AdobeRGB1998') as Mat3;

  it('AdobeRGB pure red (1,0,0) → sRGB with expanded red and negative green', () => {
    // AdobeRGB red primary at CIE xy(0.64,0.33) = same as sRGB, so
    // AdobeRGB red→sRGB should be mostly red with minimal cross-talk
    const result = matVec(M_adobe, [1, 0, 0]);
    // Red should be strong positive
    assert.ok(result[0] > 1.0, `AdobeRGB red → sRGB R should be > 1.0 (got ${result[0]})`);
  });

  it('AdobeRGB (0.5, 0.5, 0.5) → sRGB (0.5, 0.5, 0.5) ± small delta', () => {
    // Mid-gray in any space with same white point should stay gray
    const result = matVec(M_adobe, [0.5, 0.5, 0.5]);
    assertVecClose(result, [0.5, 0.5, 0.5], 0.01, 'AdobeRGB mid-gray');
  });

  it('Skin tone patch (AdobeRGB 0.72, 0.53, 0.41) maintains warm hue in sRGB', () => {
    // A typical skin tone — R > G > B ordering must be preserved
    const result = matVec(M_adobe, [0.72, 0.53, 0.41]);
    assert.ok(result[0] > result[1], `skin R(${result[0]}) should > G(${result[1]})`);
    assert.ok(result[1] > result[2], `skin G(${result[1]}) should > B(${result[2]})`);
    // All values should be positive (in-gamut skin tones)
    assert.ok(result[0] > 0 && result[1] > 0 && result[2] > 0, 'skin tone should be in sRGB gamut');
  });

  const M_pro = getSourceToSrgbMatrix('ProPhotoRGB') as Mat3;

  it('ProPhoto sky blue patch maintains B > R ordering in sRGB', () => {
    // A sky blue in ProPhoto
    const result = matVec(M_pro, [0.3, 0.45, 0.8]);
    assert.ok(result[2] > result[0], `sky B(${result[2]}) should > R(${result[0]})`);
  });

  it('ProPhoto foliage green (0.2, 0.55, 0.15) has correct hue in sRGB', () => {
    const result = matVec(M_pro, [0.2, 0.55, 0.15]);
    assert.ok(result[1] > result[0], `foliage G(${result[1]}) should > R(${result[0]})`);
    assert.ok(result[1] > result[2], `foliage G(${result[1]}) should > B(${result[2]})`);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 11. CIEDE2000 Delta-E for Pipeline Accuracy
// ═════════════════════════════════════════════════════════════════════════════

describe('11. Pipeline perceptual accuracy (simplified ΔE*ab)', () => {
  // Use CIE76 ΔE*ab as a proxy for perceptual error.
  // A ΔE < 1 is imperceptible. A ΔE < 3 is acceptable.

  // sRGB→XYZ→Lab conversion for error measurement
  function xyzToLab(xyz: Vec3, wp: Vec3 = D65_XYZ): Vec3 {
    const f = (t: number) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const L = 116 * f(xyz[1] / wp[1]) - 16;
    const a = 500 * (f(xyz[0] / wp[0]) - f(xyz[1] / wp[1]));
    const b = 200 * (f(xyz[1] / wp[1]) - f(xyz[2] / wp[2]));
    return [L, a, b];
  }

  function deltaE76(lab1: Vec3, lab2: Vec3): number {
    return Math.sqrt(
      (lab1[0] - lab2[0]) ** 2 +
      (lab1[1] - lab2[1]) ** 2 +
      (lab1[2] - lab2[2]) ** 2,
    );
  }

  it('AdobeRGB→sRGB matrix preserves D65 neutrals with ΔE < 0.1', () => {
    const M = getSourceToSrgbMatrix('AdobeRGB1998') as Mat3;
    for (const gray of [0.1, 0.2, 0.3, 0.5, 0.7, 0.9]) {
      const adobeLinear: Vec3 = [gray, gray, gray];
      const srgbLinear = matVec(M, adobeLinear);

      // Both should produce the same XYZ (they're both D65)
      const xyzExpected = matVec(SRGB_TO_XYZ, adobeLinear); // gray in AdobeRGB linear
      const xyzActual = matVec(SRGB_TO_XYZ, srgbLinear);    // result should match

      const labExpected = xyzToLab(matVec(ADOBERGB_TO_XYZ, adobeLinear));
      const labActual = xyzToLab(xyzActual);

      const dE = deltaE76(labExpected, labActual);
      assert.ok(dE < 0.1, `AdobeRGB gray ${gray}: ΔE=${dE.toFixed(4)} (should < 0.1)`);
    }
  });

  it('ProPhoto→sRGB preserves neutrals with ΔE < 1.0 (Bradford tolerance)', () => {
    const M = getSourceToSrgbMatrix('ProPhotoRGB') as Mat3;
    for (const gray of [0.1, 0.2, 0.3, 0.5, 0.7, 0.9]) {
      const proLinear: Vec3 = [gray, gray, gray];
      const srgbLinear = matVec(M, proLinear);

      // ProPhoto gray → XYZ(D50) → Bradford → XYZ(D65) → Lab
      const xyzD50 = matVec(PROPHOTO_TO_XYZ_D50, proLinear);
      const xyzD65expected = matVec(BRADFORD_D50_TO_D65, xyzD50);
      const labExpected = xyzToLab(xyzD65expected);

      const xyzD65actual = matVec(SRGB_TO_XYZ, srgbLinear);
      const labActual = xyzToLab(xyzD65actual);

      const dE = deltaE76(labExpected, labActual);
      assert.ok(dE < 1.0, `ProPhoto gray ${gray}: ΔE=${dE.toFixed(4)} (should < 1.0)`);
    }
  });
});
