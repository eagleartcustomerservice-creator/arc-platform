import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeJpegPreview, writeTiff16 } from '../../dist-app/src/chroma/engine/exportWriters.js';
import type { OutputImage } from '../../src/chroma/engine/types.js';

function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function makeImage(w: number, h: number, fillByte: number, icc?: Buffer): OutputImage {
  const bytes = Buffer.alloc(w * h * 3 * 2, fillByte);
  const pixels = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  return {
    width: w,
    height: h,
    channels: 3,
    pixels: new Uint16Array(pixels),
    outputIccProfile: icc,
  };
}

test('writeJpegPreview is deterministic for same RGB16 input', async () => {
  const img = makeImage(64, 64, 0x12);

  const a = await writeJpegPreview(img);
  const b = await writeJpegPreview(img);

  assert.equal(sha256Hex(a), sha256Hex(b));
});

test('writeTiff16 is deterministic for same RGB16+ICC input', async () => {
  const icc = Buffer.from('ICC_FAKE_PROFILE_BYTES');
  const img = makeImage(32, 32, 0x34, icc);

  const a = await writeTiff16(img, true);
  const b = await writeTiff16(img, true);

  assert.equal(sha256Hex(a), sha256Hex(b));
});
