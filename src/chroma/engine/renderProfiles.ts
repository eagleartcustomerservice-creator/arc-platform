/**
 * Render profile definitions for the proof-render kernel.
 *
 * A render profile specifies the deterministic output format, bit depth,
 * and color management policy for a given render kind.
 */

export type RenderProfile = {
  id: string;
  kind: 'proof' | 'master';
  format: 'tiff_16';
  bitDepth: 16;
  compression: 'lzw';
  dpiX: number;
  dpiY: number;
  workingSpace: 'AdobeRGB1998';
  iccIntent: 'relative_colorimetric' | 'perceptual' | 'absolute_colorimetric';
  blackPointCompensation: boolean;
  chromaSubsampling?: string;
};

/**
 * proof_v1: First production proof profile.
 *
 * - Working space: Adobe RGB 1998 (CPC-declared)
 * - Output: 16-bit LZW TIFF, 300 DPI
 * - ICC: relative_colorimetric with BPC (print standard)
 * - ICC transform: LittleCMS via lcms2-native convertRgb16
 */
export const PROOF_V1: RenderProfile = {
  id: 'proof_v1',
  kind: 'proof',
  format: 'tiff_16',
  bitDepth: 16,
  compression: 'lzw',
  dpiX: 300,
  dpiY: 300,
  workingSpace: 'AdobeRGB1998',
  iccIntent: 'relative_colorimetric',
  blackPointCompensation: true,
};

/**
 * Sharp colorspace string for our working space.
 * libvips uses 'srgb' internally for all RGB, but we manage ICC explicitly.
 */
export const WORKING_SPACE_SHARP = 'srgb' as const;
