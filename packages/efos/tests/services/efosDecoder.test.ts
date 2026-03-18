/**
 * efosDecoder — Rgb8ToRgb16StripAdapter test suite
 *
 * Covers:
 *   - Constructor validation (channels !== 3 throws)
 *   - meta() returns correct dimensions, bits_per_channel, channels
 *   - readRgb16Strip row reading (first row, second row, all rows)
 *   - Boundary behavior: beyond height, clamping h to remaining rows
 *   - 8-bit promotion arithmetic (val * 257): 0 -> 0, 127 -> 32639, 255 -> 65535
 *   - Strip length correctness
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Rgb8ToRgb16StripAdapter } from '../../src/services/efosDecoder.js';
import type { DecodedImage } from '../../src/types/efosRip.js';

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Build a minimal DecodedImage for testing.
 * Pixels are packed RGB8: [r0,g0,b0, r1,g1,b1, ...]
 */
function makeDecoded(
  width: number,
  height: number,
  pixelValues: number[],
  overrides: Partial<DecodedImage> = {},
): DecodedImage {
  return {
    pixels: Buffer.from(pixelValues),
    width,
    height,
    channels: 3 as const,
    bitDepth: 8 as const,
    format: 'rgb8',
    ...overrides,
  };
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('Rgb8ToRgb16StripAdapter', () => {
  it('constructor throws if channels !== 3', () => {
    const decoded: DecodedImage = {
      pixels: Buffer.from([0, 0, 0, 0]),
      width: 1,
      height: 1,
      channels: 4 as 3 | 4,
      bitDepth: 8,
      format: 'rgba8',
    };

    assert.throws(
      () => new Rgb8ToRgb16StripAdapter(decoded),
      /requires 3-channel input/,
    );
  });

  it('meta() returns correct dimensions', () => {
    const decoded = makeDecoded(40, 30, new Array(40 * 30 * 3).fill(0));
    const adapter = new Rgb8ToRgb16StripAdapter(decoded);
    const m = adapter.meta();

    assert.equal(m.width_px, 40);
    assert.equal(m.height_px, 30);
  });

  it('meta() bits_per_channel is always 16', () => {
    const decoded = makeDecoded(2, 2, new Array(2 * 2 * 3).fill(128));
    const adapter = new Rgb8ToRgb16StripAdapter(decoded);
    const m = adapter.meta();

    assert.equal(m.bits_per_channel, 16);
    assert.equal(m.channels, 3);
  });

  it('readRgb16Strip(0, 1) returns first row promoted to 16-bit (val * 257)', async () => {
    // 3x2 image: row0 = [10,20,30, 40,50,60, 70,80,90], row1 = [100,110,120, ...]
    const pixels = [
      10, 20, 30,  40, 50, 60,  70, 80, 90,
      100, 110, 120,  130, 140, 150,  160, 170, 180,
    ];
    const decoded = makeDecoded(3, 2, pixels);
    const adapter = new Rgb8ToRgb16StripAdapter(decoded);

    const strip = await adapter.readRgb16Strip(0, 1);

    assert.equal(strip.length, 3 * 1 * 3); // width * h * channels
    assert.equal(strip[0], 10 * 257);
    assert.equal(strip[1], 20 * 257);
    assert.equal(strip[2], 30 * 257);
    assert.equal(strip[3], 40 * 257);
    assert.equal(strip[4], 50 * 257);
    assert.equal(strip[5], 60 * 257);
    assert.equal(strip[6], 70 * 257);
    assert.equal(strip[7], 80 * 257);
    assert.equal(strip[8], 90 * 257);
  });

  it('readRgb16Strip(1, 1) returns second row', async () => {
    const pixels = [
      10, 20, 30,  40, 50, 60,
      100, 110, 120,  130, 140, 150,
    ];
    const decoded = makeDecoded(2, 2, pixels);
    const adapter = new Rgb8ToRgb16StripAdapter(decoded);

    const strip = await adapter.readRgb16Strip(1, 1);

    assert.equal(strip.length, 2 * 1 * 3);
    assert.equal(strip[0], 100 * 257);
    assert.equal(strip[1], 110 * 257);
    assert.equal(strip[2], 120 * 257);
    assert.equal(strip[3], 130 * 257);
    assert.equal(strip[4], 140 * 257);
    assert.equal(strip[5], 150 * 257);
  });

  it('readRgb16Strip(0, H) returns all rows', async () => {
    const W = 2, H = 3;
    const pixels: number[] = [];
    for (let i = 0; i < W * H * 3; i++) pixels.push(i % 256);
    const decoded = makeDecoded(W, H, pixels);
    const adapter = new Rgb8ToRgb16StripAdapter(decoded);

    const strip = await adapter.readRgb16Strip(0, H);

    assert.equal(strip.length, W * H * 3);
    // Check every value is promoted correctly
    for (let i = 0; i < strip.length; i++) {
      assert.equal(strip[i], pixels[i] * 257, `strip[${i}] should be ${pixels[i]} * 257`);
    }
  });

  it('readRgb16Strip beyond height returns empty Uint16Array', async () => {
    const decoded = makeDecoded(2, 2, new Array(2 * 2 * 3).fill(50));
    const adapter = new Rgb8ToRgb16StripAdapter(decoded);

    const strip = await adapter.readRgb16Strip(5, 1);

    assert.ok(strip instanceof Uint16Array);
    assert.equal(strip.length, 0);
  });

  it('readRgb16Strip clamps h to remaining rows', async () => {
    // 2x3 image, request y0=2, h=5 -> should get only 1 row (row 2)
    const W = 2, H = 3;
    const pixels: number[] = [];
    for (let i = 0; i < W * H * 3; i++) pixels.push(i % 256);
    const decoded = makeDecoded(W, H, pixels);
    const adapter = new Rgb8ToRgb16StripAdapter(decoded);

    const strip = await adapter.readRgb16Strip(2, 5);

    // Only 1 row remaining (row index 2), clamped from h=5 to actualH=1
    assert.equal(strip.length, W * 1 * 3);
    // Verify it is row 2 promoted
    const row2Start = 2 * W * 3;
    for (let i = 0; i < W * 3; i++) {
      assert.equal(strip[i], pixels[row2Start + i] * 257);
    }
  });

  it('8-bit promotion: 0 -> 0, 127 -> 32639, 255 -> 65535', async () => {
    const pixels = [0, 127, 255,  0, 127, 255];
    const decoded = makeDecoded(2, 1, pixels);
    const adapter = new Rgb8ToRgb16StripAdapter(decoded);

    const strip = await adapter.readRgb16Strip(0, 1);

    // Pixel 0
    assert.equal(strip[0], 0,     '0 * 257 = 0');
    assert.equal(strip[1], 32639, '127 * 257 = 32639');
    assert.equal(strip[2], 65535, '255 * 257 = 65535');
    // Pixel 1 (same values)
    assert.equal(strip[3], 0);
    assert.equal(strip[4], 32639);
    assert.equal(strip[5], 65535);
  });

  it('strip length is width * h * 3', async () => {
    const W = 5, H = 4;
    const decoded = makeDecoded(W, H, new Array(W * H * 3).fill(100));
    const adapter = new Rgb8ToRgb16StripAdapter(decoded);

    // Request 2 rows starting at y0=1
    const strip = await adapter.readRgb16Strip(1, 2);
    assert.equal(strip.length, W * 2 * 3);

    // Request all rows
    const full = await adapter.readRgb16Strip(0, H);
    assert.equal(full.length, W * H * 3);
  });
});
