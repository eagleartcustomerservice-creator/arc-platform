/**
 * Browser-side TIFF decoder using utif2.
 * Decodes 8/16-bit TIFF (including multi-page) and returns an ImageData-compatible result.
 */
import UTIF from 'utif2';

export type ProfileHint = 'srgb' | 'adobe_rgb' | 'prophoto' | 'unknown';

export interface DecodedImage {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  profileHint: ProfileHint;
}

/**
 * Decode a TIFF file (ArrayBuffer) into RGBA pixel data.
 * Uses the first IFD (page) of the TIFF.
 */
export function decodeTiff(buffer: ArrayBuffer): DecodedImage {
  const ifds = UTIF.decode(buffer);
  if (ifds.length === 0) throw new Error('No pages found in TIFF');

  // Decode the first page
  UTIF.decodeImage(buffer, ifds[0]);
  const page = ifds[0];

  const width = page.width;
  const height = page.height;
  if (!width || !height) throw new Error(`Invalid TIFF dimensions: ${width}x${height}`);

  const rgba = UTIF.toRGBA8(page);
  if (!rgba || rgba.length === 0) throw new Error('TIFF decode produced no pixel data');
  if (rgba.length !== width * height * 4) {
    throw new Error(`TIFF pixel data size mismatch: got ${rgba.length}, expected ${width * height * 4}`);
  }

  // Ensure alpha channel is fully opaque — some TIFF formats produce alpha=0
  // from UTIF.toRGBA8 which renders as invisible black in WebGL.
  const pixels = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  for (let i = 3; i < pixels.length; i += 4) {
    pixels[i] = 255;
  }

  // Extract ICC profile hint from TIFF tag 34675
  const profileHint = extractProfileHint(page as Record<string, unknown>);

  return {
    width,
    height,
    rgba: pixels,
    profileHint,
  };
}

/** Extract a profile hint from the TIFF IFD's ICC tag (t34675). */
function extractProfileHint(page: Record<string, unknown>): ProfileHint {
  const tag = page.t34675;
  if (!tag) return 'unknown';

  let bytes: Uint8Array;
  if (tag instanceof Uint8Array) {
    bytes = tag;
  } else if (Array.isArray(tag)) {
    bytes = Uint8Array.from(tag as ArrayLike<number>);
  } else if (tag instanceof ArrayBuffer) {
    bytes = new Uint8Array(tag);
  } else if (ArrayBuffer.isView(tag)) {
    bytes = new Uint8Array(tag.buffer, tag.byteOffset, tag.byteLength);
  } else {
    return 'unknown';
  }

  if (bytes.length < 128) return 'unknown';

  // Scan the ICC profile for known description strings
  const ascii = profileToAscii(bytes);
  const lower = ascii.toLowerCase();

  if (lower.includes('srgb') || lower.includes('iec61966') || lower.includes('iec 61966')) {
    return 'srgb';
  }
  if (lower.includes('adobe rgb') || lower.includes('adobergb')) {
    return 'adobe_rgb';
  }
  if (lower.includes('prophoto') || lower.includes('romm rgb') || lower.includes('eci-rgb')) {
    return 'prophoto';
  }

  return 'unknown';
}

/** Best-effort ASCII extraction from ICC profile bytes for profile identification. */
function profileToAscii(bytes: Uint8Array): string {
  const len = Math.min(bytes.length, 4096);
  let out = '';
  for (let i = 0; i < len; i++) {
    const c = bytes[i];
    out += c >= 32 && c <= 126 ? String.fromCharCode(c) : ' ';
  }
  return out;
}

/**
 * Decode a TIFF File/Blob and produce an HTMLCanvasElement
 * that can be used as an image source for WebGL textures.
 */
export async function decodeTiffToCanvas(file: File): Promise<HTMLCanvasElement> {
  const buffer = await file.arrayBuffer();
  const { width, height, rgba } = decodeTiff(buffer);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Cannot create 2D context for TIFF decode');

  // Copy into a fresh Uint8ClampedArray backed by a plain ArrayBuffer
  // to satisfy the ImageData constructor's type constraint (no SharedArrayBuffer).
  const pixels = new Uint8ClampedArray(rgba.length);
  pixels.set(rgba);
  const imageData = new ImageData(pixels, width, height);
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}
