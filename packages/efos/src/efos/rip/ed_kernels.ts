/**
 * EFOS Error-Diffusion Kernel Weights — Standalone module
 *
 * Canonical, normalized kernel weight tables for the four supported
 * error-diffusion kernels. Each kernel's weights sum to 1.0.
 *
 * Usage:
 *   import { edWeights } from './ed_kernels.js';
 *   const weights = edWeights('floyd_steinberg');
 *
 * These are the same weights precomputed in screening_normalize.ts
 * but exposed independently for direct use in tests and the dither
 * function.
 */

import type { EdKernel } from './dither_error_diffusion.js';

export interface EdWeight {
  dx: number;
  dy: number;
  w: number;
}

/**
 * Return normalized kernel weights for the given error-diffusion kernel.
 * All weights sum to 1.0.
 */
export function edWeights(kernel: EdKernel): EdWeight[] {
  if (kernel === 'floyd_steinberg') {
    //       X  7/16
    //  3/16  5/16  1/16
    return [
      { dx: 1, dy: 0, w: 7 / 16 },
      { dx: -1, dy: 1, w: 3 / 16 },
      { dx: 0, dy: 1, w: 5 / 16 },
      { dx: 1, dy: 1, w: 1 / 16 },
    ];
  }

  if (kernel === 'atkinson') {
    // Atkinson: 6 equal coefficients, normalized to sum=1
    const base = [
      { dx: 1, dy: 0, w: 1 },
      { dx: 2, dy: 0, w: 1 },
      { dx: -1, dy: 1, w: 1 },
      { dx: 0, dy: 1, w: 1 },
      { dx: 1, dy: 1, w: 1 },
      { dx: 0, dy: 2, w: 1 },
    ];
    const sum = base.reduce((a, b) => a + b.w, 0);
    return base.map(e => ({ dx: e.dx, dy: e.dy, w: e.w / sum }));
  }

  if (kernel === 'stucki') {
    // Stucki: /42 divisor
    const base = [
      { dx: 1, dy: 0, w: 8 }, { dx: 2, dy: 0, w: 4 },
      { dx: -2, dy: 1, w: 2 }, { dx: -1, dy: 1, w: 4 }, { dx: 0, dy: 1, w: 8 },
      { dx: 1, dy: 1, w: 4 }, { dx: 2, dy: 1, w: 2 },
      { dx: -2, dy: 2, w: 1 }, { dx: -1, dy: 2, w: 2 }, { dx: 0, dy: 2, w: 4 },
      { dx: 1, dy: 2, w: 2 }, { dx: 2, dy: 2, w: 1 },
    ];
    const sum = base.reduce((a, b) => a + b.w, 0);
    return base.map(e => ({ dx: e.dx, dy: e.dy, w: e.w / sum }));
  }

  // cortex_judice_ninke: /48 divisor
  const jjn = [
    { dx: 1, dy: 0, w: 7 }, { dx: 2, dy: 0, w: 5 },
    { dx: -2, dy: 1, w: 3 }, { dx: -1, dy: 1, w: 5 }, { dx: 0, dy: 1, w: 7 },
    { dx: 1, dy: 1, w: 5 }, { dx: 2, dy: 1, w: 3 },
    { dx: -2, dy: 2, w: 1 }, { dx: -1, dy: 2, w: 3 }, { dx: 0, dy: 2, w: 5 },
    { dx: 1, dy: 2, w: 3 }, { dx: 2, dy: 2, w: 1 },
  ];
  const sum = jjn.reduce((a, b) => a + b.w, 0);
  return jjn.map(e => ({ dx: e.dx, dy: e.dy, w: e.w / sum }));
}
