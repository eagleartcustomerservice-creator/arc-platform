/**
 * Precomputed source→sRGB primary conversion matrices for GLSL upload.
 *
 * Column-major Float32Arrays matching the row-major matrices in
 * src/cms/kernel/primaryMatrix.ts (server-side).
 *
 * These are computed offline from:
 *   AdobeRGB→sRGB = XYZ_TO_SRGB × ADOBERGB_TO_XYZ  (both D65)
 *   ProPhoto→sRGB = XYZ_TO_SRGB × BRADFORD_D50_TO_D65 × PROPHOTO_TO_XYZ_D50
 */

const IDENTITY = new Float32Array([
  1, 0, 0,
  0, 1, 0,
  0, 0, 1,
]);

// AdobeRGB→sRGB (column-major for GLSL mat3)
// Row-major: [[1.39828,-0.39828,0],[0,1,0],[0.00006,-0.04292,1.04296]]
// Precomputed from XYZ_TO_SRGB × ADOBERGB_TO_XYZ (both D65)
const ADOBERGB_TO_SRGB = new Float32Array([
  // col 0          col 1          col 2
   1.39828,  0.00000,  0.00006,
  -0.39828,  1.00000, -0.04292,
   0.00000,  0.00000,  1.04296,
]);

// ProPhoto→sRGB (column-major for GLSL mat3)
// Row-major: [[2.03408,-0.72733,-0.30674],[-0.22881,1.23173,-0.00292],[-0.00849,-0.15328,1.16186]]
// Precomputed from XYZ_TO_SRGB × BRADFORD_D50_TO_D65 × PROPHOTO_TO_XYZ_D50
const PROPHOTO_TO_SRGB = new Float32Array([
  // col 0          col 1          col 2
   2.03408, -0.22881, -0.00849,
  -0.72733,  1.23173, -0.15328,
  -0.30674, -0.00292,  1.16186,
]);

/**
 * Get the source→sRGB primary matrix as a column-major Float32Array
 * for GLSL mat3 uniform upload.
 *
 * @param ws Working space identifier matching CmsWorkingSpace union
 */
export function getSourceToSrgbFloat32(ws: string): Float32Array {
  switch (ws) {
    case 'AdobeRGB1998': return ADOBERGB_TO_SRGB;
    case 'ProPhotoRGB':  return PROPHOTO_TO_SRGB;
    default:             return IDENTITY;
  }
}

/**
 * Check if source working space needs primary conversion.
 */
export function needsPrimaryConversion(ws: string): boolean {
  return ws === 'AdobeRGB1998' || ws === 'ProPhotoRGB';
}
