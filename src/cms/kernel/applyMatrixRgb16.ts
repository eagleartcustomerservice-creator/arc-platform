/**
 * Apply a 3×3 color matrix to an interleaved RGB16 buffer in-place.
 *
 * Used for white balance (Bradford chromatic adaptation) and other
 * linear color transforms on raw 16-bit pixel data.
 *
 * Input/output values are stored as uint16 [0..65535].
 * The proof kernel linearizes (sRGB → linear) before calling this
 * function, so the data is in normalized linear domain [0..1].
 */

export type Mat3 = [[number, number, number], [number, number, number], [number, number, number]];

function clampU16(v: number): number {
  if (v < 0) return 0;
  if (v > 65535) return 65535;
  return Math.round(v);
}

/**
 * Apply a 3×3 matrix to every pixel of an interleaved RGB16 buffer in-place.
 *
 * Buffer layout: R16 G16 B16 R16 G16 B16 ... (6 bytes per pixel, native endian via Uint16Array).
 *
 * The matrix operates in normalized [0..1] domain:
 *   [R', G', B'] = A × [R, G, B]
 *   where R = u16[i] / 65535, etc.
 *
 * Results are clamped to [0..65535].
 */
export function applyMatrixToRgb16(
  buf: Buffer,
  width: number,
  height: number,
  A: Mat3,
): void {
  const u16 = new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
  const pixelCount = width * height;
  const scale = 1 / 65535;

  for (let p = 0; p < pixelCount; p++) {
    const base = p * 3;
    const r = u16[base] * scale;
    const g = u16[base + 1] * scale;
    const b = u16[base + 2] * scale;

    u16[base]     = clampU16((A[0][0] * r + A[0][1] * g + A[0][2] * b) * 65535);
    u16[base + 1] = clampU16((A[1][0] * r + A[1][1] * g + A[1][2] * b) * 65535);
    u16[base + 2] = clampU16((A[2][0] * r + A[2][1] * g + A[2][2] * b) * 65535);
  }
}

/**
 * Check if a 3×3 matrix is approximately identity (within tolerance).
 */
export function isMatrixIdentity(A: Mat3, tol = 1e-6): boolean {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const expected = r === c ? 1 : 0;
      if (Math.abs(A[r][c] - expected) > tol) return false;
    }
  }
  return true;
}
