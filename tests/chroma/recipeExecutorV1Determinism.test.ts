import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { applyRecipeToLinear16 } from '../../dist-app/src/chroma/engine/executeRecipe.js';
import type { RawLinear16Image } from '../../src/chroma/engine/types.js';

function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

test('executor v1 deterministic with temp/tint + rotate + tone', async () => {
  const width = 48;
  const height = 32;
  const channels = 3 as const;
  const bytes = Buffer.alloc(width * height * channels * 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 17) & 0xff;

  const pixels = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  const linear: RawLinear16Image = {
    width,
    height,
    channels,
    pixels: new Uint16Array(pixels),
  };

  const recipe = {
    ops: {
      wb: { mode: 'temp_tint', temp_k: 6200, tint: 35 },
      tone: {
        exposure_ev: 0.25,
        contrast: 12,
        highlights: -20,
        shadows: 30,
        curve: { mode: 's_curve', points: null },
      },
      transform: {
        rotate_deg: 92,
        flip_x: true,
        flip_y: false,
        crop: {
          mode: 'rect_norm',
          rect_norm: { x: 0.05, y: 0.1, w: 0.9, h: 0.8 },
        },
      },
    },
  };

  const a = await applyRecipeToLinear16(linear, recipe);
  const b = await applyRecipeToLinear16(linear, recipe);

  assert.equal(a.width, b.width);
  assert.equal(a.height, b.height);
  assert.equal(a.channels, b.channels);

  const aBuf = Buffer.from(a.pixels.buffer, a.pixels.byteOffset, a.pixels.byteLength);
  const bBuf = Buffer.from(b.pixels.buffer, b.pixels.byteOffset, b.pixels.byteLength);
  assert.equal(sha256Hex(aBuf), sha256Hex(bBuf));

  // crop: 48x32 -> 43x25, then rotate ~90 -> 25x43
  assert.equal(a.width, 25);
  assert.equal(a.height, 43);
});
