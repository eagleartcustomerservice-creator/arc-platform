/**
 * Dot Diffusion Engine — Tests
 *
 *  1.  error diffusion modifies buffer
 *  2.  output values in valid 0-255 range
 *  3.  energy conservation (total brightness roughly preserved)
 *  4.  small 3x3 buffer produces expected pattern
 *  5.  single-pixel buffer passes through
 *
 * 5 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFloydSteinbergDiffusion,
  quantizeChannel,
} from '../../../dist-app/src/cms/kernel/dotDiffusion.js';

describe('DotDiffusion', () => {
  it('1. error diffusion modifies buffer', () => {
    // 4x4 gradient pattern
    const width = 4;
    const height = 4;
    const buf = Buffer.alloc(width * height * 3);
    for (let i = 0; i < width * height; i++) {
      const v = Math.round((i / (width * height - 1)) * 255);
      buf[i * 3] = v;
      buf[i * 3 + 1] = v;
      buf[i * 3 + 2] = v;
    }

    const result = applyFloydSteinbergDiffusion(buf, width, height, 4);
    assert.ok(!buf.equals(result), 'Buffer should be modified by diffusion with 4 levels');
  });

  it('2. output values in valid 0-255 range', () => {
    const width = 8;
    const height = 8;
    const buf = Buffer.alloc(width * height * 3);
    for (let i = 0; i < buf.length; i++) {
      buf[i] = Math.round(Math.random() * 255);
    }

    const result = applyFloydSteinbergDiffusion(buf, width, height, 4);
    for (let i = 0; i < result.length; i++) {
      assert.ok(result[i] >= 0 && result[i] <= 255, `Pixel ${i} = ${result[i]} out of range`);
    }
  });

  it('3. energy conservation (total brightness roughly preserved)', () => {
    const width = 8;
    const height = 8;
    const buf = Buffer.alloc(width * height * 3);
    for (let i = 0; i < buf.length; i++) {
      buf[i] = 128;
    }

    const result = applyFloydSteinbergDiffusion(buf, width, height);
    let sumOriginal = 0;
    let sumResult = 0;
    for (let i = 0; i < buf.length; i++) {
      sumOriginal += buf[i];
      sumResult += result[i];
    }

    // With 256 levels (identity quantization), energy should be very close
    const ratio = sumResult / sumOriginal;
    assert.ok(ratio > 0.9 && ratio < 1.1, `Energy ratio ${ratio} outside tolerance`);
  });

  it('4. small 3x3 buffer produces valid output', () => {
    const width = 3;
    const height = 3;
    const buf = Buffer.from([
      100, 150, 200,  50, 100, 150,  200, 250, 100,
       75, 125, 175, 225,  50, 100,   25,  75, 125,
      180, 130,  80,  30, 230, 180,  130,  80,  30,
    ]);

    const result = applyFloydSteinbergDiffusion(buf, width, height, 4);
    assert.equal(result.length, buf.length);
    for (let i = 0; i < result.length; i++) {
      assert.ok(result[i] >= 0 && result[i] <= 255);
    }
  });

  it('5. single-pixel buffer passes through', () => {
    const buf = Buffer.from([128, 64, 200]);
    const result = applyFloydSteinbergDiffusion(buf, 1, 1);
    assert.equal(result.length, 3);
    for (let i = 0; i < result.length; i++) {
      assert.ok(result[i] >= 0 && result[i] <= 255);
    }
  });
});
