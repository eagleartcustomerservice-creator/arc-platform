/**
 * PSSE Engine — Tests
 *
 *  1.  Gaussian kernel normalized
 *  2.  diffusion convolution blurs
 *  3.  substrate absorption darkens
 *  4.  full PSSE modifies buffer
 *  5.  zero diffusion rate = no convolution change
 *
 * 5 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateGaussianKernel,
  applyDiffusionConvolution,
  applySubstrateAbsorption,
  applyPredictiveDiffusion,
  CHROMALUXE_DIFFUSION_PROFILE,
} from '../../../dist-app/src/cms/kernel/psseEngine.js';

describe('PSSE Engine', () => {
  it('1. Gaussian kernel normalized', () => {
    const kernel = generateGaussianKernel(2);
    const sum = kernel.reduce((a: number, b: number) => a + b, 0);
    assert.ok(Math.abs(sum - 1.0) < 0.001, `Kernel sum ${sum} should be ~1.0`);
    // Size should be (2*2+1)^2 = 25
    assert.equal(kernel.length, 25);
    // Center value should be the largest
    const center = kernel[12]; // index (2*5 + 2) = 12
    assert.ok(kernel.every((v: number) => v <= center + 0.0001), 'Center should be max value');
  });

  it('2. diffusion convolution blurs', () => {
    // Create a buffer with a single bright pixel surrounded by dark
    const width = 5;
    const height = 5;
    const buf = Buffer.alloc(width * height * 3, 0);
    const centerIdx = (2 * width + 2) * 3;
    buf[centerIdx] = 255;
    buf[centerIdx + 1] = 255;
    buf[centerIdx + 2] = 255;

    const kernel = generateGaussianKernel(1);
    const result = applyDiffusionConvolution(buf, width, height, kernel, 1, 0.8);

    // Center pixel should be dimmer
    assert.ok(result[centerIdx] < 255, `Center ${result[centerIdx]} should be < 255 after blur`);
    // Neighbor pixel should be brighter than 0
    const neighborIdx = (2 * width + 3) * 3;
    assert.ok(result[neighborIdx] > 0, `Neighbor ${result[neighborIdx]} should be > 0 after blur`);
  });

  it('3. substrate absorption darkens', () => {
    const width = 4;
    const height = 4;
    const buf = Buffer.alloc(width * height * 3, 180);

    const result = applySubstrateAbsorption(buf, width, height, 1.35);

    // gamma > 1 darkens values (especially midtones)
    // (180/255)^1.35 < 180/255, so output < 180
    assert.ok(result[0] < 180, `Absorption output ${result[0]} should be < 180`);
    assert.ok(result[0] > 0, 'Output should remain positive');
  });

  it('4. full PSSE modifies buffer', () => {
    const width = 8;
    const height = 8;
    const buf = Buffer.alloc(width * height * 3, 128);

    const result = applyPredictiveDiffusion(buf, width, height);
    assert.equal(result.length, buf.length);
    // Uniform buffer + convolution + gamma -> should be darker
    assert.ok(result[0] < 128, `PSSE output ${result[0]} should be < 128 (darkened by absorption)`);
  });

  it('5. zero diffusion rate = convolution pass-through', () => {
    const width = 4;
    const height = 4;
    const buf = Buffer.alloc(width * height * 3, 100);

    const kernel = generateGaussianKernel(1);
    const result = applyDiffusionConvolution(buf, width, height, kernel, 1, 0);

    // Rate 0 means 100% original, 0% convolved
    assert.ok(buf.equals(result), 'Zero rate should produce identical buffer');
  });
});
