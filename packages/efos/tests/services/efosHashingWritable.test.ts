/**
 * HashingWritable — test suite
 *
 * Covers:
 *   - Pass-through to inner stream
 *   - Correct SHA-256 for known input
 *   - Empty stream → sha256 of empty
 *   - Large data correctness
 *   - Throws if digestHex called before end
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { createHash } from 'node:crypto';
import { HashingWritable } from '../../src/services/efosHashingWritable.js';

// ── Helpers ─────────────────────────────────────────────────────────

/** Collect all chunks written to a writable into a single buffer. */
class CollectorWritable extends Writable {
  chunks: Buffer[] = [];

  override _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    callback();
  }

  collected(): Buffer {
    return Buffer.concat(this.chunks);
  }
}

/** Promisify end-of-stream for the HashingWritable. */
function finished(stream: Writable): Promise<void> {
  return new Promise((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

// ── Tests ───────────────────────────────────────────────────────────

describe('HashingWritable', () => {
  it('passes through all chunks to inner stream', async () => {
    const inner = new CollectorWritable();
    const hw = new HashingWritable(inner);

    hw.write(Buffer.from('hello'));
    hw.write(Buffer.from(' world'));
    hw.end();
    await finished(hw);

    assert.equal(inner.collected().toString(), 'hello world');
  });

  it('correct SHA-256 for known input', async () => {
    const inner = new CollectorWritable();
    const hw = new HashingWritable(inner);

    hw.write(Buffer.from('hello world'));
    hw.end();
    await finished(hw);

    const expected = sha256Hex('hello world');
    assert.equal(hw.digestHex(), expected);
    assert.equal(hw.digestHex().length, 64);
  });

  it('empty stream → sha256 of empty bytes', async () => {
    const inner = new CollectorWritable();
    const hw = new HashingWritable(inner);

    hw.end();
    await finished(hw);

    const expected = sha256Hex(Buffer.alloc(0));
    assert.equal(hw.digestHex(), expected);
    assert.equal(inner.collected().length, 0);
  });

  it('large data correctness (1MB)', async () => {
    const inner = new CollectorWritable();
    const hw = new HashingWritable(inner);

    // Write 1MB in 4KB chunks
    const chunk = Buffer.alloc(4096, 0xab);
    const totalChunks = 256; // 256 * 4096 = 1MB

    for (let i = 0; i < totalChunks; i++) {
      hw.write(chunk);
    }
    hw.end();
    await finished(hw);

    const fullBuf = Buffer.alloc(totalChunks * 4096, 0xab);
    const expected = sha256Hex(fullBuf);
    assert.equal(hw.digestHex(), expected);
    assert.equal(inner.collected().length, totalChunks * 4096);
  });

  it('throws if digestHex called before end', () => {
    const inner = new CollectorWritable();
    const hw = new HashingWritable(inner);

    hw.write(Buffer.from('data'));

    assert.throws(() => hw.digestHex(), {
      message: /called before stream ended/,
    });
  });
});
