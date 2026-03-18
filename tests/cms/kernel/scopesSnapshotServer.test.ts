import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { buildScopesFromImageBytes } from '../../../src/cms/kernel/scopesSnapshotServer.ts';

/**
 * Generate a solid-color test PNG.
 */
async function makePng(w: number, h: number, r: number, g: number, b: number): Promise<Buffer> {
  const pixels = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    pixels[i * 3] = r;
    pixels[i * 3 + 1] = g;
    pixels[i * 3 + 2] = b;
  }
  return sharp(pixels, { raw: { width: w, height: h, channels: 3 } })
    .png()
    .toBuffer();
}

describe('buildScopesFromImageBytes', () => {
  it('produces a 256×256 analysis frame', async () => {
    const png = await makePng(512, 512, 128, 64, 200);
    const scopes = await buildScopesFromImageBytes(png, 256);

    assert.equal(scopes.analysis.width, 256);
    assert.equal(scopes.analysis.height, 256);
    assert.ok(scopes.analysis.pixels_rgba8_base64.length > 0);
  });

  it('base64 analysis frame round-trips correctly', async () => {
    const png = await makePng(64, 64, 100, 150, 200);
    const scopes = await buildScopesFromImageBytes(png, 256);

    const decoded = Buffer.from(scopes.analysis.pixels_rgba8_base64, 'base64');
    // 256×256×4 = 262144 bytes
    assert.equal(decoded.length, 256 * 256 * 4);

    // First pixel should be approximately (100, 150, 200, 255)
    // Sharp resize may interpolate, but solid color should be exact
    assert.ok(Math.abs(decoded[0]! - 100) <= 2, `R=${decoded[0]}`);
    assert.ok(Math.abs(decoded[1]! - 150) <= 2, `G=${decoded[1]}`);
    assert.ok(Math.abs(decoded[2]! - 200) <= 2, `B=${decoded[2]}`);
    assert.equal(decoded[3], 255); // Alpha
  });

  it('histogram bins are arrays of 256 elements', async () => {
    const png = await makePng(64, 64, 128, 64, 200);
    const scopes = await buildScopesFromImageBytes(png, 256);

    assert.equal(scopes.histogram.binsL.length, 256);
    assert.equal(scopes.histogram.binsR.length, 256);
    assert.equal(scopes.histogram.binsG.length, 256);
    assert.equal(scopes.histogram.binsB.length, 256);
  });

  it('histogram bins are non-negative integers', async () => {
    const png = await makePng(64, 64, 50, 100, 200);
    const scopes = await buildScopesFromImageBytes(png, 256);

    for (const bins of [scopes.histogram.binsL, scopes.histogram.binsR, scopes.histogram.binsG, scopes.histogram.binsB]) {
      for (const v of bins) {
        assert.ok(v >= 0);
        assert.ok(Number.isInteger(v));
      }
    }
  });

  it('histogram max is positive for non-empty images', async () => {
    const png = await makePng(64, 64, 128, 128, 128);
    const scopes = await buildScopesFromImageBytes(png, 256);

    assert.ok(scopes.histogram.max > 0);
  });

  it('solid-color image concentrates histogram in single bin', async () => {
    const png = await makePng(256, 256, 100, 100, 100);
    const scopes = await buildScopesFromImageBytes(png, 256);

    // For a solid (100,100,100) image, R/G/B bins should spike at 100
    assert.ok(scopes.histogram.binsR[100]! > 0);
    assert.ok(scopes.histogram.binsG[100]! > 0);
    assert.ok(scopes.histogram.binsB[100]! > 0);

    // Sum of all R bins should equal pixel count (256×256)
    const totalR = scopes.histogram.binsR.reduce((a, b) => a + b, 0);
    assert.equal(totalR, 256 * 256);
  });

  it('vectorscope density is 128×128 (downsampled)', async () => {
    const png = await makePng(64, 64, 200, 100, 50);
    const scopes = await buildScopesFromImageBytes(png, 256);

    assert.equal(scopes.vectorscope.size, 128);
    assert.ok(scopes.vectorscope.dens_u16le_base64.length > 0);
  });

  it('vectorscope density base64 decodes to 128×128×2 bytes', async () => {
    const png = await makePng(64, 64, 128, 64, 200);
    const scopes = await buildScopesFromImageBytes(png, 256);

    const decoded = Buffer.from(scopes.vectorscope.dens_u16le_base64, 'base64');
    // 128×128 Uint16 = 128*128*2 = 32768 bytes
    assert.equal(decoded.length, 128 * 128 * 2);
  });

  it('vectorscope max is positive for colored images', async () => {
    const png = await makePng(64, 64, 255, 0, 0); // pure red
    const scopes = await buildScopesFromImageBytes(png, 256);

    assert.ok(scopes.vectorscope.max > 0);
  });

  it('handles small images (1×1)', async () => {
    const png = await makePng(1, 1, 50, 100, 150);
    const scopes = await buildScopesFromImageBytes(png, 256);

    assert.equal(scopes.analysis.width, 256);
    assert.equal(scopes.analysis.height, 256);
    assert.equal(scopes.histogram.binsL.length, 256);
    assert.equal(scopes.vectorscope.size, 128);
  });

  it('handles rectangular images', async () => {
    const png = await makePng(800, 200, 128, 128, 128);
    const scopes = await buildScopesFromImageBytes(png, 256);

    assert.equal(scopes.analysis.width, 256);
    assert.equal(scopes.analysis.height, 256);
  });

  it('accepts custom analysis size', async () => {
    const png = await makePng(128, 128, 64, 128, 192);
    const scopes = await buildScopesFromImageBytes(png, 64);

    assert.equal(scopes.analysis.width, 64);
    assert.equal(scopes.analysis.height, 64);

    const decoded = Buffer.from(scopes.analysis.pixels_rgba8_base64, 'base64');
    assert.equal(decoded.length, 64 * 64 * 4);
  });
});
