/**
 * Adaptive Halftone Engine — Tests
 *
 *  1.  tone classification correct
 *  2.  luminance matches BT.709
 *  3.  default ChromaLuxe profile applies
 *  4.  shadow bias compresses dark tones
 *  5.  highlight bias expands bright tones
 *
 * 5 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAdaptiveHalftone,
  classifyTone,
  computeLuminance,
  getThreshold,
  CHROMALUXE_HALFTONE_PROFILE,
} from '../../../dist-app/src/cms/kernel/adaptiveHalftone.js';

describe('AdaptiveHalftone', () => {
  it('1. tone classification correct', () => {
    assert.equal(classifyTone(0.1), 0, 'Dark luminance -> shadow');
    assert.equal(classifyTone(0.24), 0, 'Just under 0.25 -> shadow');
    assert.equal(classifyTone(0.25), 1, 'At 0.25 -> midtone');
    assert.equal(classifyTone(0.5), 1, 'Middle -> midtone');
    assert.equal(classifyTone(0.74), 1, 'Just under 0.75 -> midtone');
    assert.equal(classifyTone(0.75), 2, 'At 0.75 -> highlight');
    assert.equal(classifyTone(0.95), 2, 'Bright -> highlight');
  });

  it('2. luminance matches BT.709', () => {
    // Pure white (255,255,255) -> luminance ~1.0
    const white = computeLuminance(255, 255, 255);
    assert.ok(Math.abs(white - 1.0) < 0.01, `White luminance ${white} should be ~1.0`);

    // Pure black (0,0,0) -> luminance 0
    const black = computeLuminance(0, 0, 0);
    assert.equal(black, 0);

    // Green contributes most in BT.709
    const green = computeLuminance(0, 255, 0);
    const red = computeLuminance(255, 0, 0);
    const blue = computeLuminance(0, 0, 255);
    assert.ok(green > red, 'Green luminance > red luminance');
    assert.ok(red > blue, 'Red luminance > blue luminance');
  });

  it('3. default ChromaLuxe profile applies', () => {
    const width = 4;
    const height = 4;
    const buf = Buffer.alloc(width * height * 3, 128);

    const result = applyAdaptiveHalftone(buf, width, height);
    assert.equal(result.length, buf.length);
    // With exponent > 1, midtone values should decrease (darken)
    const midExponent = CHROMALUXE_HALFTONE_PROFILE.midtoneBias * CHROMALUXE_HALFTONE_PROFILE.dotExpansionFactor;
    assert.ok(midExponent > 1, 'Midtone exponent should be > 1');
    // 128/255 ^ 1.326 < 128/255, so output should be < 128
    assert.ok(result[0] < 128, `Midtone pixel ${result[0]} should be < 128 with exponent ${midExponent}`);
  });

  it('4. shadow bias compresses dark tones', () => {
    // Shadow pixel (dark values)
    const width = 2;
    const height = 2;
    const buf = Buffer.alloc(width * height * 3, 30); // dark

    const luminance = computeLuminance(30, 30, 30);
    assert.equal(classifyTone(luminance), 0, 'Should classify as shadow');

    const result = applyAdaptiveHalftone(buf, width, height);
    // shadowBias * dotExpansion = 0.95 * 1.3 = 1.235 (> 1 -> darkens)
    const exponent = CHROMALUXE_HALFTONE_PROFILE.shadowBias * CHROMALUXE_HALFTONE_PROFILE.dotExpansionFactor;
    assert.ok(exponent > 1, 'Shadow exponent should darken');
    // Dark values with exponent > 1 should get even darker
    assert.ok(result[0] <= 30, `Shadow pixel ${result[0]} should be <= 30`);
  });

  it('5. highlight bias expands bright tones', () => {
    // Highlight pixel (bright values)
    const width = 2;
    const height = 2;
    const buf = Buffer.alloc(width * height * 3, 220); // bright

    const luminance = computeLuminance(220, 220, 220);
    assert.equal(classifyTone(luminance), 2, 'Should classify as highlight');

    const result = applyAdaptiveHalftone(buf, width, height);
    // highlightBias * dotExpansion = 1.08 * 1.3 = 1.404 (> 1 -> darkens bright tones)
    const exponent = CHROMALUXE_HALFTONE_PROFILE.highlightBias * CHROMALUXE_HALFTONE_PROFILE.dotExpansionFactor;
    assert.ok(exponent > 1, 'Highlight exponent > 1');
    // Output should be darker than input (compensating for dot expansion on substrate)
    assert.ok(result[0] < 220, `Highlight pixel ${result[0]} should be < 220`);
  });
});
