/**
 * EFOS Hashing Writable — SHA-256 pass-through stream
 *
 * Wraps a Writable stream, updates an internal SHA-256 hash on each
 * chunk written, and forwards the chunk to the inner stream. Use this
 * to compute the hash of a streamed file (e.g. PDF) without buffering.
 *
 * Usage:
 *   import { createWriteStream } from 'node:fs';
 *   const inner = createWriteStream('/path/to/output.pdf');
 *   const hw = new HashingWritable(inner);
 *   hw.write(chunk1);
 *   hw.write(chunk2);
 *   hw.end();
 *   // After 'finish' event:
 *   const sha = hw.digestHex();
 */

import { Writable } from 'node:stream';
import { createHash, type Hash } from 'node:crypto';

export class HashingWritable extends Writable {
  private inner: Writable;
  private hash: Hash;
  private _digest: string | null = null;

  constructor(inner: Writable) {
    super();
    this.inner = inner;
    this.hash = createHash('sha256');
  }

  override _write(
    chunk: Buffer,
    encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    try {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding);
      this.hash.update(buf);
      this.inner.write(buf, encoding, callback);
    } catch (err: any) {
      callback(err);
    }
  }

  override _final(callback: (error?: Error | null) => void): void {
    this._digest = this.hash.digest('hex');
    this.inner.end(callback);
  }

  /**
   * Returns the final SHA-256 hex digest.
   * Must be called after the stream has ended (after 'finish' event).
   * Throws if called before end().
   */
  digestHex(): string {
    if (this._digest === null) {
      throw new Error('HashingWritable: digestHex() called before stream ended. Call end() first.');
    }
    return this._digest;
  }
}
