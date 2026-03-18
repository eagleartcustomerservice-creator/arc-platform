import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import { atomicWriteFile } from '../../src/services/efosAtomicWrite.js';

describe('efosAtomicWrite', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-atomic-'));

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('writes data and reads back correctly', () => {
    const outPath = path.join(tmpDir, 'test1.bin');
    const data = new Uint8Array([1, 2, 3, 4, 5]);
    atomicWriteFile(outPath, data);

    const read = fs.readFileSync(outPath);
    assert.deepEqual(new Uint8Array(read), data);
  });

  it('creates parent directories if they do not exist', () => {
    const outPath = path.join(tmpDir, 'nested', 'deep', 'dir', 'file.bin');
    const data = new Uint8Array([0xca, 0xfe]);
    atomicWriteFile(outPath, data);

    assert.ok(fs.existsSync(outPath));
    const read = fs.readFileSync(outPath);
    assert.deepEqual(new Uint8Array(read), data);
  });

  it('file contents match exactly', () => {
    const outPath = path.join(tmpDir, 'exact.bin');
    const data = Buffer.from('hello world', 'utf-8');
    atomicWriteFile(outPath, new Uint8Array(data));

    const read = fs.readFileSync(outPath, 'utf-8');
    assert.equal(read, 'hello world');
  });

  it('no leftover .tmp files after write', () => {
    const subDir = path.join(tmpDir, 'notmp');
    fs.mkdirSync(subDir, { recursive: true });

    const outPath = path.join(subDir, 'clean.bin');
    atomicWriteFile(outPath, new Uint8Array([0xab]));

    const files = fs.readdirSync(subDir);
    const tmpFiles = files.filter((f) => f.startsWith('.tmp.'));
    assert.equal(tmpFiles.length, 0, 'no .tmp files should remain');
  });

  it('overwrites an existing file', () => {
    const outPath = path.join(tmpDir, 'overwrite.bin');
    atomicWriteFile(outPath, new Uint8Array([1, 2, 3]));
    atomicWriteFile(outPath, new Uint8Array([4, 5, 6, 7]));

    const read = fs.readFileSync(outPath);
    assert.deepEqual(new Uint8Array(read), new Uint8Array([4, 5, 6, 7]));
  });

  it('handles large data (1 MB)', () => {
    const outPath = path.join(tmpDir, 'large.bin');
    const data = new Uint8Array(1024 * 1024);
    for (let i = 0; i < data.length; i++) data[i] = i & 0xff;

    atomicWriteFile(outPath, data);

    const read = fs.readFileSync(outPath);
    assert.equal(read.length, 1024 * 1024);
    assert.deepEqual(new Uint8Array(read), data);
  });

  it('handles empty data', () => {
    const outPath = path.join(tmpDir, 'empty.bin');
    atomicWriteFile(outPath, new Uint8Array(0));

    const stat = fs.statSync(outPath);
    assert.equal(stat.size, 0);
  });

  it('concurrent writes to different paths do not conflict', async () => {
    const paths = Array.from({ length: 10 }, (_, i) =>
      path.join(tmpDir, `concurrent-${i}.bin`),
    );

    await Promise.all(
      paths.map((p, i) => {
        return new Promise<void>((resolve) => {
          const data = new Uint8Array(1024);
          data.fill(i & 0xff);
          atomicWriteFile(p, data);
          resolve();
        });
      }),
    );

    for (let i = 0; i < paths.length; i++) {
      const read = fs.readFileSync(paths[i]);
      assert.equal(read.length, 1024);
      assert.equal(read[0], i & 0xff);
      assert.equal(read[1023], i & 0xff);
    }
  });
});
