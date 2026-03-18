import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';
import { mergeImagePair } from '../../src/cms/kernel/photoMerge.ts';

const require = createRequire(import.meta.url);

async function makeTiffBuffer(w: number, h: number, sceneOffsetX: number = 0): Promise<Buffer> {
  const sharp = require('sharp');
  const buf = Buffer.alloc(w * h * 3 * 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = x + sceneOffsetX;
      const val = Math.round(
        (Math.sin(sx * 0.08) * Math.cos(y * 0.1) * 0.4 +
         Math.sin(sx * 0.2 + y * 0.15) * 0.3 + 0.5) * 65535,
      );
      const clamped = Math.max(0, Math.min(65535, val));
      const idx = (y * w + x) * 6;
      buf.writeUInt16LE(clamped, idx);
      buf.writeUInt16LE(clamped, idx + 2);
      buf.writeUInt16LE(clamped, idx + 4);
    }
  }
  return sharp(buf, { raw: { width: w, height: h, channels: 3 } })
    .toColourspace('rgb16')
    .tiff({ compression: 'none' })
    .toBuffer();
}

describe('PhotoMerge kernel', () => {
  it('merges two horizontally overlapping images', async () => {
    const w = 200, h = 100;
    const overlap = 50; // 25% of width
    const tiffA = await makeTiffBuffer(w, h, 0);
    const tiffB = await makeTiffBuffer(w, h, w - overlap);

    const result = await mergeImagePair(tiffA, tiffB, {
      positionHint: 'left-right',
      overlapPct: 25,
    });

    assert.ok(result.buffer.length > 0, 'output buffer should not be empty');
    assert.ok(result.width >= w, `merged width ${result.width} should be >= single image ${w}`);
    assert.ok(result.height >= h, `merged height ${result.height} should be >= input height ${h}`);
    assert.equal(result.fingerprint.length, 64, 'should have SHA-256 fingerprint');
  });

  it('returns valid TIFF buffer', async () => {
    const sharp = require('sharp');
    const w = 100, h = 80;
    const tiffA = await makeTiffBuffer(w, h, 0);
    const tiffB = await makeTiffBuffer(w, h, w * 0.75);

    const result = await mergeImagePair(tiffA, tiffB, {
      positionHint: 'left-right',
      overlapPct: 25,
    });

    const meta = await sharp(result.buffer).metadata();
    assert.equal(meta.format, 'tiff');
    assert.ok(meta.channels === 3 || meta.channels === 4);
  });

  it('rejects empty buffers', async () => {
    await assert.rejects(
      () => mergeImagePair(Buffer.alloc(0), Buffer.alloc(100), { positionHint: 'left-right', overlapPct: 25 }),
      /input.*empty/i,
    );
  });
});
