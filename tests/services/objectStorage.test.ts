import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import ObjectStorageService, { computeBufferHashes } from '../../dist-app/services/objectStorage.js';

describe('ObjectStorageService', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (!dir) continue;
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('stores immutable content-addressed objects on filesystem adapter', async () => {
    const basePath = await fs.mkdtemp(path.join(os.tmpdir(), 'arc-media-'));
    tempDirs.push(basePath);

    const storage = new ObjectStorageService({
      provider: 'filesystem',
      bucketName: 'test-bucket',
      basePath
    });

    const data = Buffer.from('immutable-media-content');
    const hashes = computeBufferHashes(data);
    const objectKey = storage.buildContentAddressedKey(hashes.sha256, 'master.jpg', 'image/jpeg', 'media');

    const stored = await storage.putImmutableBuffer({
      objectKey,
      data,
      expectedSha256: hashes.sha256
    });

    assert.strictEqual(stored.provider, 'filesystem');
    assert.strictEqual(stored.bucketName, 'test-bucket');
    assert.strictEqual(stored.objectKey, objectKey);
    assert.strictEqual(stored.etag, hashes.sha256);

    const readBack = await storage.readObjectBuffer({ objectKey });
    assert.deepStrictEqual(readBack, data);

    const storedAgain = await storage.putImmutableBuffer({
      objectKey,
      data,
      expectedSha256: hashes.sha256
    });
    assert.strictEqual(storedAgain.objectKey, objectKey);
  });

  it('rejects traversal object keys', async () => {
    const basePath = await fs.mkdtemp(path.join(os.tmpdir(), 'arc-media-'));
    tempDirs.push(basePath);

    const storage = new ObjectStorageService({
      provider: 'filesystem',
      basePath
    });

    const data = Buffer.from('test');
    const hashes = computeBufferHashes(data);

    await assert.rejects(
      storage.putImmutableBuffer({
        objectKey: '../escape.bin',
        data,
        expectedSha256: hashes.sha256
      })
    );
  });
});
