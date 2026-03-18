/**
 * EFOS Pack Bits — Compact pixel representation for transport / storage
 *
 * Converts u8 screened plane output to packed-bit formats.
 *
 * Current:
 *   pack1bpp — binary plane {0,255} → 1 bit per pixel, MSB-first, row-major
 *
 * Extension path (later):
 *   pack2bpp — 4-level plane {0,85,170,255} → 2 bits per pixel
 *   pack4bpp — 16-level plane → 4 bits per pixel (nibble-packed)
 *
 * Packed row stride = ceil(w / bitsPerPixel / 8) bytes per row.
 *
 * Forensic guarantee:
 *   sha256(packed) is deterministic for a given u8 plane + w + h.
 *   Store this alongside the u8 sha for bitstream verification.
 */

// ── 1bpp ───────────────────────────────────────────────────────────────────

/**
 * Pack a binary u8 plane into 1 bit per pixel, MSB-first, row-major.
 *
 * Input contract:
 *   • u8.length === w * h
 *   • pixel values must be binary: 0 (dot off) or 255 (dot on)
 *   • Pixel ≥ 128 → bit = 1 (dot on); < 128 → bit = 0 (dot off)
 *
 * Output:
 *   • Uint8Array of length ceil(w / 8) * h
 *   • Bit layout: byte 0 = pixels 0..7 of row 0, MSB = pixel 0
 *   • Partial last byte is zero-padded on the low bits
 *
 * @param u8  Screened plane (binary u8 output from ditherErrorDiffusionNLevel)
 * @param w   Strip width in pixels
 * @param h   Strip height in pixels
 */
export function pack1bpp(u8: Uint8Array, w: number, h: number): Uint8Array {
  if (u8.length !== w * h) {
    throw new Error(`pack1bpp: size mismatch: expected ${w * h}, got ${u8.length}`);
  }

  const rowBytes = Math.ceil(w / 8);
  const out      = new Uint8Array(rowBytes * h); // zero-initialized

  for (let y = 0; y < h; y++) {
    const rowOffIn  = y * w;
    const rowOffOut = y * rowBytes;

    for (let x = 0; x < w; x++) {
      const bit = u8[rowOffIn + x] >= 128 ? 1 : 0;
      if (bit === 0) continue; // already 0 from initialization

      // MSB-first: pixel x goes into bit (7 - (x & 7)) of byte (x >> 3)
      const byteIdx = rowOffOut + (x >> 3);
      const bitIdx  = 7 - (x & 7);
      out[byteIdx] |= (1 << bitIdx);
    }
  }

  return out;
}

/**
 * Unpack a 1bpp buffer back to u8 {0,255} for verification.
 *
 * @param packed   Output from pack1bpp
 * @param w        Original strip width in pixels
 * @param h        Original strip height in pixels
 */
export function unpack1bpp(packed: Uint8Array, w: number, h: number): Uint8Array {
  const rowBytes = Math.ceil(w / 8);
  if (packed.length !== rowBytes * h) {
    throw new Error(`unpack1bpp: size mismatch: expected ${rowBytes * h}, got ${packed.length}`);
  }

  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const rowOffIn  = y * rowBytes;
    const rowOffOut = y * w;

    for (let x = 0; x < w; x++) {
      const byteIdx = rowOffIn + (x >> 3);
      const bitIdx  = 7 - (x & 7);
      out[rowOffOut + x] = (packed[byteIdx] >> bitIdx) & 1 ? 255 : 0;
    }
  }
  return out;
}
