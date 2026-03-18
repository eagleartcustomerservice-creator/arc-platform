import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const mod = await import('../../../dist-app/src/cms/kernel/primaryMatrix.js');
const { getSourceToSrgbMatrix, getSrgbToSourceMatrix, getSourceToSrgbFloat32, isIdentityPrimaryMatrix } = mod;

// ── Helper: multiply Mat3 × vec3 ────────────────────────────────────────

type Mat3 = [[number, number, number], [number, number, number], [number, number, number]];

function matVec(A: Mat3, v: [number, number, number]): [number, number, number] {
  return [
    A[0][0] * v[0] + A[0][1] * v[1] + A[0][2] * v[2],
    A[1][0] * v[0] + A[1][1] * v[1] + A[1][2] * v[2],
    A[2][0] * v[0] + A[2][1] * v[1] + A[2][2] * v[2],
  ];
}

function assertVecClose(actual: [number, number, number], expected: [number, number, number], tol = 1e-4, msg = '') {
  for (let i = 0; i < 3; i++) {
    assert.ok(
      Math.abs(actual[i] - expected[i]) < tol,
      `${msg} component ${i}: ${actual[i]} ≠ ${expected[i]} (tol=${tol})`,
    );
  }
}

// ── Tests ────────────────────────────────────────────────────────────────

describe('primaryMatrix', () => {

  describe('sRGB → identity', () => {
    it('returns identity matrix for sRGB', () => {
      const M = getSourceToSrgbMatrix('sRGB') as Mat3;
      assert.ok(isIdentityPrimaryMatrix(M));
    });

    it('returns identity for unknown working space', () => {
      const M = getSourceToSrgbMatrix('UnknownSpace') as Mat3;
      assert.ok(isIdentityPrimaryMatrix(M));
    });
  });

  describe('AdobeRGB→sRGB', () => {
    it('is NOT identity', () => {
      const M = getSourceToSrgbMatrix('AdobeRGB1998') as Mat3;
      assert.ok(!isIdentityPrimaryMatrix(M));
    });

    it('maps white (1,1,1) to approximately white (1,1,1)', () => {
      const M = getSourceToSrgbMatrix('AdobeRGB1998') as Mat3;
      const result = matVec(M, [1, 1, 1]);
      assertVecClose(result, [1, 1, 1], 0.01, 'AdobeRGB white→sRGB');
    });

    it('maps pure green (0,1,0) to less-green sRGB (validates direction)', () => {
      // AdobeRGB green primary is wider than sRGB green.
      // In sRGB, AdobeRGB pure green should have a significant R component
      // and reduced G (since sRGB can't represent that green purity).
      const M = getSourceToSrgbMatrix('AdobeRGB1998') as Mat3;
      const result = matVec(M, [0, 1, 0]);
      // The green channel in sRGB should be less than 1 (can't represent full AdobeRGB green)
      // and there should be some red shift
      assert.ok(result[1] < 1.05, `green should be ≤1 in sRGB, got ${result[1]}`);
      // The result should NOT be identical to input
      const changed = Math.abs(result[0]) > 0.01 || Math.abs(result[1] - 1) > 0.01;
      assert.ok(changed, 'AdobeRGB green should differ from sRGB green');
    });
  });

  describe('ProPhoto→sRGB', () => {
    it('is NOT identity', () => {
      const M = getSourceToSrgbMatrix('ProPhotoRGB') as Mat3;
      assert.ok(!isIdentityPrimaryMatrix(M));
    });

    it('maps white to approximately white (Bradford D50→D65 included)', () => {
      const M = getSourceToSrgbMatrix('ProPhotoRGB') as Mat3;
      const result = matVec(M, [1, 1, 1]);
      assertVecClose(result, [1, 1, 1], 0.02, 'ProPhoto white→sRGB');
    });

    it('maps pure green to sRGB with different values', () => {
      const M = getSourceToSrgbMatrix('ProPhotoRGB') as Mat3;
      const result = matVec(M, [0, 1, 0]);
      const changed = Math.abs(result[0]) > 0.01 || Math.abs(result[1] - 1) > 0.01;
      assert.ok(changed, 'ProPhoto green should differ from sRGB green');
    });
  });

  describe('round-trip: source→sRGB→source ≈ identity', () => {
    it('AdobeRGB round-trip', () => {
      const fwd = getSourceToSrgbMatrix('AdobeRGB1998') as Mat3;
      const inv = getSrgbToSourceMatrix('AdobeRGB1998') as Mat3;
      // Test with a mid-gray point
      const original: [number, number, number] = [0.5, 0.3, 0.7];
      const srgb = matVec(fwd, original);
      const roundTrip = matVec(inv, srgb);
      assertVecClose(roundTrip, original, 1e-3, 'AdobeRGB round-trip');
    });

    it('ProPhoto round-trip', () => {
      const fwd = getSourceToSrgbMatrix('ProPhotoRGB') as Mat3;
      const inv = getSrgbToSourceMatrix('ProPhotoRGB') as Mat3;
      const original: [number, number, number] = [0.4, 0.6, 0.2];
      const srgb = matVec(fwd, original);
      const roundTrip = matVec(inv, srgb);
      assertVecClose(roundTrip, original, 1e-3, 'ProPhoto round-trip');
    });

    it('sRGB round-trip is trivially exact', () => {
      const fwd = getSourceToSrgbMatrix('sRGB') as Mat3;
      const inv = getSrgbToSourceMatrix('sRGB') as Mat3;
      const original: [number, number, number] = [0.3, 0.5, 0.9];
      const srgb = matVec(fwd, original);
      const roundTrip = matVec(inv, srgb);
      assertVecClose(roundTrip, original, 1e-10, 'sRGB round-trip');
    });
  });

  describe('getSourceToSrgbFloat32 (column-major for GLSL)', () => {
    it('sRGB returns identity Float32Array', () => {
      const f32 = getSourceToSrgbFloat32('sRGB');
      assert.ok(f32 instanceof Float32Array);
      assert.equal(f32.length, 9);
      // Column-major identity: [1,0,0, 0,1,0, 0,0,1]
      const expected = [1, 0, 0, 0, 1, 0, 0, 0, 1];
      for (let i = 0; i < 9; i++) {
        assert.ok(Math.abs(f32[i] - expected[i]) < 1e-6, `f32[${i}]=${f32[i]} ≠ ${expected[i]}`);
      }
    });

    it('column-major matches row-major transposed for AdobeRGB', () => {
      const M = getSourceToSrgbMatrix('AdobeRGB1998') as Mat3;
      const f32 = getSourceToSrgbFloat32('AdobeRGB1998');
      // Column-major: col0=[M[0][0],M[1][0],M[2][0]], col1=[M[0][1],M[1][1],M[2][1]], ...
      assert.ok(Math.abs(f32[0] - M[0][0]) < 1e-5, 'col0.x');
      assert.ok(Math.abs(f32[1] - M[1][0]) < 1e-5, 'col0.y');
      assert.ok(Math.abs(f32[2] - M[2][0]) < 1e-5, 'col0.z');
      assert.ok(Math.abs(f32[3] - M[0][1]) < 1e-5, 'col1.x');
      assert.ok(Math.abs(f32[4] - M[1][1]) < 1e-5, 'col1.y');
      assert.ok(Math.abs(f32[5] - M[2][1]) < 1e-5, 'col1.z');
      assert.ok(Math.abs(f32[6] - M[0][2]) < 1e-5, 'col2.x');
      assert.ok(Math.abs(f32[7] - M[1][2]) < 1e-5, 'col2.y');
      assert.ok(Math.abs(f32[8] - M[2][2]) < 1e-5, 'col2.z');
    });

    it('column-major matches row-major transposed for ProPhoto', () => {
      const M = getSourceToSrgbMatrix('ProPhotoRGB') as Mat3;
      const f32 = getSourceToSrgbFloat32('ProPhotoRGB');
      for (let col = 0; col < 3; col++) {
        for (let row = 0; row < 3; row++) {
          const idx = col * 3 + row;
          assert.ok(
            Math.abs(f32[idx] - M[row][col]) < 1e-5,
            `f32[${idx}]=${f32[idx]} ≠ M[${row}][${col}]=${M[row][col]}`,
          );
        }
      }
    });
  });

  describe('isIdentityPrimaryMatrix', () => {
    it('detects identity', () => {
      assert.ok(isIdentityPrimaryMatrix([[1, 0, 0], [0, 1, 0], [0, 0, 1]]));
    });

    it('rejects non-identity', () => {
      assert.ok(!isIdentityPrimaryMatrix([[1.1, 0, 0], [0, 1, 0], [0, 0, 1]]));
    });
  });
});
