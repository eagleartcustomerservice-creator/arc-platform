import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

let sharp: any;
try {
  sharp = require('sharp');
} catch {
  sharp = null;
}

// Dynamic import — tests run against compiled output
const mod = await (sharp
  ? import('../../../dist-app/src/chroma/engine/decodeSharp.js')
  : Promise.resolve(null));

const skip = !sharp || !mod;

test('decodeSharp: decode 1x1 red PNG to Linear16', { skip }, async () => {
  const { decodeToLinear16 } = mod!;
  const png = await sharp!({
    create: { width: 1, height: 1, channels: 3, background: { r: 255, g: 0, b: 0 } },
  })
    .png()
    .toBuffer();

  const result = await decodeToLinear16(png);
  assert.equal(result.width, 1);
  assert.equal(result.height, 1);
  assert.equal(result.channels, 3);
  assert.equal(result.pixels.length, 3);
  // Red channel should be non-zero, green and blue should be 0.
  // Sharp zero-extends 8-bit source (255 → 255 in U16), not scale (255 → 65535).
  assert.ok(result.pixels[0] > 0, `red channel should be non-zero, got ${result.pixels[0]}`);
  assert.equal(result.pixels[1], 0, 'green channel should be 0');
  assert.equal(result.pixels[2], 0, 'blue channel should be 0');
});

test('decodeSharp: decode 2x2 TIFF to Linear16', { skip }, async () => {
  const { decodeToLinear16 } = mod!;
  const tiff = await sharp!({
    create: { width: 2, height: 2, channels: 3, background: { r: 128, g: 64, b: 192 } },
  })
    .tiff()
    .toBuffer();

  const result = await decodeToLinear16(tiff);
  assert.equal(result.width, 2);
  assert.equal(result.height, 2);
  assert.equal(result.channels, 3);
  assert.equal(result.pixels.length, 2 * 2 * 3);
});

test('decodeSharp: alpha channel stripping', { skip }, async () => {
  const { decodeToLinear16 } = mod!;
  // Create RGBA image
  const rgba = await sharp!({
    create: { width: 4, height: 4, channels: 4, background: { r: 100, g: 200, b: 50, alpha: 0.5 } },
  })
    .png()
    .toBuffer();

  const result = await decodeToLinear16(rgba);
  assert.equal(result.channels, 3, 'should strip alpha to 3 channels');
  assert.equal(result.pixels.length, 4 * 4 * 3);
});

test('decodeSharp: rejects empty buffer', { skip }, async () => {
  const { decodeToLinear16 } = mod!;
  await assert.rejects(
    () => decodeToLinear16(Buffer.alloc(0)),
    (err: any) => err.code === 'decodeSharp.empty_input',
  );
});

test('decodeSharp: rejects corrupt input', { skip }, async () => {
  const { decodeToLinear16 } = mod!;
  const garbage = Buffer.from('not an image at all');
  await assert.rejects(
    () => decodeToLinear16(garbage),
    (err: any) => err instanceof Error,
  );
});

test('decodeSharp: decode JPEG to Linear16', { skip }, async () => {
  const { decodeToLinear16 } = mod!;
  const jpeg = await sharp!({
    create: { width: 8, height: 8, channels: 3, background: { r: 0, g: 255, b: 0 } },
  })
    .jpeg({ quality: 100 })
    .toBuffer();

  const result = await decodeToLinear16(jpeg);
  assert.equal(result.width, 8);
  assert.equal(result.height, 8);
  assert.equal(result.channels, 3);
  assert.equal(result.pixels.length, 8 * 8 * 3);
});

test('decodeSharp: output pixels are Uint16Array', { skip }, async () => {
  const { decodeToLinear16 } = mod!;
  const png = await sharp!({
    create: { width: 2, height: 2, channels: 3, background: { r: 100, g: 100, b: 100 } },
  })
    .png()
    .toBuffer();

  const result = await decodeToLinear16(png);
  assert.ok(result.pixels instanceof Uint16Array, 'pixels should be Uint16Array');
});
