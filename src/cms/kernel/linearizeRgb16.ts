/**
 * sRGB linearize / delinearize for 16-bit RGB buffers.
 *
 * Precomputed 65 536-entry LUTs for the sRGB IEC 61966-2-1 piecewise
 * transfer function.  Built once at module load (~128 KB each).
 *
 * These match the client GPU shader's sRGB_to_linear / linear_to_sRGB
 * functions exactly, ensuring identical tonal behaviour between the
 * server proof kernel and the browser preview.
 */

// ── LUT construction (lazy singleton) ────────────────────────────────────

let _srgbToLinear: Uint16Array | null = null;
let _linearToSrgb: Uint16Array | null = null;

function getSrgbToLinearLut(): Uint16Array {
  if (_srgbToLinear) return _srgbToLinear;
  const lut = new Uint16Array(65536);
  for (let i = 0; i < 65536; i++) {
    const c = i / 65535;
    const lin = c <= 0.04045
      ? c / 12.92
      : Math.pow((c + 0.055) / 1.055, 2.4);
    lut[i] = Math.round(Math.min(1, Math.max(0, lin)) * 65535);
  }
  _srgbToLinear = lut;
  return lut;
}

function getLinearToSrgbLut(): Uint16Array {
  if (_linearToSrgb) return _linearToSrgb;
  const lut = new Uint16Array(65536);
  for (let i = 0; i < 65536; i++) {
    const c = i / 65535;
    const enc = c <= 0.0031308
      ? 12.92 * c
      : 1.055 * Math.pow(c, 1.0 / 2.4) - 0.055;
    lut[i] = Math.round(Math.min(1, Math.max(0, enc)) * 65535);
  }
  _linearToSrgb = lut;
  return lut;
}

// ── Profile-aware LUT construction (lazy singletons) ────────────────────

let _adobeToLinear: Uint16Array | null = null;
let _prophotToLinear: Uint16Array | null = null;

function getAdobeRgbToLinearLut(): Uint16Array {
  if (_adobeToLinear) return _adobeToLinear;
  const lut = new Uint16Array(65536);
  // Adobe RGB 1998: pure power γ = 2.19921875 (256/116.666... exact spec)
  const gamma = 2.19921875;
  for (let i = 0; i < 65536; i++) {
    const c = i / 65535;
    lut[i] = Math.round(Math.min(1, Math.max(0, Math.pow(c, gamma))) * 65535);
  }
  _adobeToLinear = lut;
  return lut;
}

function getProPhotoToLinearLut(): Uint16Array {
  if (_prophotToLinear) return _prophotToLinear;
  const lut = new Uint16Array(65536);
  // ProPhoto RGB: pure power γ = 1.8
  const gamma = 1.8;
  for (let i = 0; i < 65536; i++) {
    const c = i / 65535;
    lut[i] = Math.round(Math.min(1, Math.max(0, Math.pow(c, gamma))) * 65535);
  }
  _prophotToLinear = lut;
  return lut;
}

// ── Public types ─────────────────────────────────────────────────────────

export type ProfileTF = 'sRGB' | 'AdobeRGB' | 'ProPhoto';

// ── Public API ───────────────────────────────────────────────────────────

/**
 * Convert an interleaved RGB16 buffer from sRGB gamma-encoded to linear
 * light, in-place.
 *
 * Buffer layout: R16 G16 B16 R16 G16 B16 ... (6 bytes per pixel,
 * native endian via Uint16Array).
 */
export function linearizeRgb16(buf: Buffer, width: number, height: number): void {
  const lut = getSrgbToLinearLut();
  const u16 = new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
  const len = width * height * 3;
  for (let i = 0; i < len; i++) {
    u16[i] = lut[u16[i]];
  }
}

/**
 * Profile-aware linearization: selects the correct transfer function
 * (sRGB piecewise, AdobeRGB γ2.2, ProPhoto γ1.8) based on source profile.
 */
export function linearizeRgb16WithProfile(buf: Buffer, width: number, height: number, tf: ProfileTF): void {
  let lut: Uint16Array;
  switch (tf) {
    case 'AdobeRGB': lut = getAdobeRgbToLinearLut(); break;
    case 'ProPhoto':  lut = getProPhotoToLinearLut(); break;
    default:          lut = getSrgbToLinearLut(); break;
  }
  const u16 = new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
  const len = width * height * 3;
  for (let i = 0; i < len; i++) {
    u16[i] = lut[u16[i]];
  }
}

/**
 * Convert an interleaved RGB16 buffer from linear light back to sRGB
 * gamma-encoded, in-place.
 */
export function delinearizeRgb16(buf: Buffer, width: number, height: number): void {
  const lut = getLinearToSrgbLut();
  const u16 = new Uint16Array(buf.buffer, buf.byteOffset, buf.byteLength / 2);
  const len = width * height * 3;
  for (let i = 0; i < len; i++) {
    u16[i] = lut[u16[i]];
  }
}
