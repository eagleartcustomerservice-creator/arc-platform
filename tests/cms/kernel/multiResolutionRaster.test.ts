/**
 * Multi-Resolution Raster Engine — Tests
 *
 *  1.  smoothing reduces noise
 *  2.  edge pixels unchanged
 *  3.  adaptive smoothing preserves high-frequency
 *  4.  adaptive smoothing blends low-frequency
 *  5.  blend factor 0 = no change
 *
 * 5 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMultiResolutionSmoothing,
  applyAdaptiveSmoothing,
  computeLocalFrequency,
} from '../../../dist-app/src/cms/kernel/multiResolutionRaster.js';

describe('MultiResolutionRaster', () => {
  it('1. smoothing reduces noise', () => {
    // Create a 5x5 noisy buffer
    const width = 5;
    const height = 5;
    const buf = Buffer.alloc(width * height * 3);
    for (let i = 0; i < buf.length; i++) {
      buf[i] = (i % 2 === 0) ? 200 : 50; // alternating high/low noise
    }

    const result = applyMultiResolutionSmoothing(buf, width, height, 0.5);

    // Interior pixels should have reduced variance compared to input
    let inputVariance = 0;
    let outputVariance = 0;
    const ch = 3;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * ch;
        inputVariance += Math.abs(buf[idx] - 125);
        outputVariance += Math.abs(result[idx] - 125);
      }
    }
    assert.ok(outputVariance < inputVariance, 'Smoothing should reduce variance');
  });

  it('2. edge pixels unchanged', () => {
    const width = 4;
    const height = 4;
    const buf = Buffer.alloc(width * height * 3, 128);

    const result = applyMultiResolutionSmoothing(buf, width, height, 0.5);

    // Top-left corner pixel (0,0) should be unchanged
    assert.equal(result[0], buf[0]);
    assert.equal(result[1], buf[1]);
    assert.equal(result[2], buf[2]);

    // Bottom-right corner pixel
    const lastIdx = ((height - 1) * width + (width - 1)) * 3;
    assert.equal(result[lastIdx], buf[lastIdx]);
  });

  it('3. adaptive smoothing preserves high-frequency', () => {
    // Create a buffer with a strong edge (high frequency)
    const width = 5;
    const height = 5;
    const buf = Buffer.alloc(width * height * 3, 128);
    // Create a sharp vertical edge at x=2
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 3;
        const v = x < 2 ? 20 : 220;
        buf[idx] = v; buf[idx + 1] = v; buf[idx + 2] = v;
      }
    }

    const result = applyAdaptiveSmoothing(buf, width, height, 10, 0.5);

    // The edge pixel at (2, 2) should be high-frequency and preserved
    const freq = computeLocalFrequency(buf, width, 2, 2);
    assert.ok(freq > 10, `Edge frequency ${freq} should be above threshold`);
    // The edge pixel should be unchanged (or very close)
    const edgeIdx = (2 * width + 2) * 3;
    assert.equal(result[edgeIdx], buf[edgeIdx]);
  });

  it('4. adaptive smoothing blends low-frequency', () => {
    // Create uniform buffer with one noisy interior pixel
    const width = 5;
    const height = 5;
    const buf = Buffer.alloc(width * height * 3, 100);
    // Add slight noise to center pixel — still low frequency
    const centerIdx = (2 * width + 2) * 3;
    buf[centerIdx] = 105;
    buf[centerIdx + 1] = 105;
    buf[centerIdx + 2] = 105;

    const freq = computeLocalFrequency(buf, width, 2, 2);
    assert.ok(freq < 30, `Low-frequency area should be below threshold, got ${freq}`);

    const result = applyAdaptiveSmoothing(buf, width, height, 30, 0.5);

    // Center pixel should be blended closer to neighbors (100)
    assert.ok(
      Math.abs(result[centerIdx] - 100) < Math.abs(buf[centerIdx] - 100),
      'Low-freq pixel should be smoothed toward neighbors',
    );
  });

  it('5. blend factor 0 = no change', () => {
    const width = 5;
    const height = 5;
    const buf = Buffer.alloc(width * height * 3);
    for (let i = 0; i < buf.length; i++) buf[i] = Math.round(Math.random() * 255);

    const result = applyMultiResolutionSmoothing(buf, width, height, 0);
    assert.ok(buf.equals(result), 'Blend factor 0 should produce identical buffer');
  });
});
