import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { applyRecipeToLinear16 } from '../../dist-app/src/chroma/engine/executeRecipe.js';
import type { RawLinear16Image } from '../../src/chroma/engine/types.js';

function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

test('as-shot WB is deterministic for fixed metadata', async () => {
  const width = 16;
  const height = 16;
  const channels = 3 as const;
  const bytes = Buffer.alloc(width * height * channels * 2, 0x22);
  const samples = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  const linear: RawLinear16Image = {
    width,
    height,
    channels,
    pixels: new Uint16Array(samples),
  };

  const recipe = {
    ops: {
      wb: { mode: 'as_shot' },
      tone: {
        exposure_ev: 0,
        contrast: 0,
        highlights: 0,
        shadows: 0,
        curve: { mode: 'linear', points: null },
      },
      transform: {
        rotate_deg: 0,
        flip_x: false,
        flip_y: false,
        crop: { mode: 'none', rect_norm: null },
      },
    },
  };

  const metadata = { as_shot_wb: { mR: 1.12, mG: 1.0, mB: 0.91 } };

  const a = await applyRecipeToLinear16(linear, recipe, metadata);
  const b = await applyRecipeToLinear16(linear, recipe, metadata);
  const neutral = await applyRecipeToLinear16(linear, recipe, {
    as_shot_wb: { mR: 1.0, mG: 1.0, mB: 1.0 },
  });

  const aBuf = Buffer.from(a.pixels.buffer, a.pixels.byteOffset, a.pixels.byteLength);
  const bBuf = Buffer.from(b.pixels.buffer, b.pixels.byteOffset, b.pixels.byteLength);
  const neutralBuf = Buffer.from(neutral.pixels.buffer, neutral.pixels.byteOffset, neutral.pixels.byteLength);

  assert.equal(sha256Hex(aBuf), sha256Hex(bBuf));
  assert.notEqual(sha256Hex(aBuf), sha256Hex(neutralBuf));
});
