/**
 * LUT packing for WebGL2 — exact 16-bit precision via RGBA8 hi/lo encoding.
 *
 * Format: 256×256 RGBA8 texture = 65536 texels.
 * Each texel stores one LUT entry:
 *   R = (value >> 8) & 0xFF   (high byte)
 *   G = value & 0xFF          (low byte)
 *   B = 0
 *   A = 255
 *
 * Shader reconstructs: value = R*256 + G (0..65535), then normalizes to [0,1].
 *
 * This gives exact 16-bit LUT semantics matching the server-side proof pipeline,
 * without requiring R16UI/R16F extensions.
 */

/**
 * Pack a 65536-entry Uint16Array LUT into RGBA8 data for a 256×256 texture.
 */
export function packLut16ToRGBA8(lut: Uint16Array): Uint8Array {
  if (lut.length !== 65536) {
    throw new Error(`lut_length_must_be_65536, got ${lut.length}`);
  }

  const out = new Uint8Array(65536 * 4);
  for (let i = 0; i < 65536; i++) {
    const v = lut[i];
    const base = i * 4;
    out[base] = (v >> 8) & 0xff;     // R = hi byte
    out[base + 1] = v & 0xff;         // G = lo byte
    out[base + 2] = 0;                // B = unused
    out[base + 3] = 255;              // A = opaque
  }
  return out;
}

/**
 * Create or update a 256×256 RGBA8 LUT texture on the GPU.
 *
 * Uses NEAREST filtering (no interpolation — we want exact LUT lookup)
 * and CLAMP_TO_EDGE wrapping.
 */
export function createOrUpdateLutTexture(
  gl: WebGL2RenderingContext,
  existingTex: WebGLTexture | null,
  packedRGBA: Uint8Array,
): WebGLTexture {
  const tex = existingTex ?? gl.createTexture();
  if (!tex) throw new Error('failed_to_create_lut_texture');

  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

  // NEAREST: exact code lookup, no blending between entries
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // Upload 256×256 RGBA8
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    256,
    256,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    packedRGBA,
  );

  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}
