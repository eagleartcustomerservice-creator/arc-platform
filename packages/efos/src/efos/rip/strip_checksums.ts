/**
 * EFOS Strip Checksums — SHA-256 of raw and packed pixel buffers
 *
 * These checksums are audit primitives:
 *   • sha256(u8_plane)     — forensic identity of the 8-bit screened plane
 *   • sha256(packed_plane) — forensic identity of the packed transport form
 *
 * Both are stored per-channel per strip event, enabling:
 *   • Bitstream replay verification
 *   • Packed/unpacked cross-verification
 *   • Tamper detection for any re-encoding step
 */

import { createHash } from 'node:crypto';

/**
 * Compute SHA-256 of a Uint8Array (any length).
 * Returns lowercase hex string (64 chars).
 *
 * Used for:
 *   - per-channel u8 screened planes (levelValuesU8 output)
 *   - per-channel packed planes (pack1bpp / future pack2bpp, pack4bpp)
 */
export function sha256U8(buf: Uint8Array): string {
  return createHash('sha256').update(buf).digest('hex');
}
