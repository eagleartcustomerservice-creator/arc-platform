import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { applyRecipeToLinear16 } from '../../dist-app/src/chroma/engine/executeRecipe.js';
import type { RawLinear16Image } from '../../src/chroma/engine/types.js';

function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

test('recipe executor is deterministic for same seed and recipe', async () => {
  const width = 64;
  const height = 64;
  const channels = 3 as const;
  const pixels = new Uint16Array(width * height * channels);

  for (let i = 0; i < pixels.length; i += 1) {
    pixels[i] = (i * 31) & 0xffff;
  }

  const linear: RawLinear16Image = { width, height, channels, pixels };

  const recipe = {
    ops: {
      wb: { mode: 'multipliers', multipliers: [1.1, 1.0, 0.95] },
      tone: {
        exposure_ev: 0.5,
        contrast: 15,
        curve: { mode: 's_curve', points: null },
      },
      transform: {
        crop: { mode: 'rect_norm', rect_norm: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } },
        rotate_deg: 0,
        flip_x: false,
        flip_y: false,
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

  assert.equal(a.width, 51);
  assert.equal(a.height, 51);
});
