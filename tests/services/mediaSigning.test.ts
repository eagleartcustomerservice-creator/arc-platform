import { describe, it } from 'node:test';
import assert from 'node:assert';
import MediaSigningService from '../../dist-app/services/mediaSigning.js';

describe('MediaSigningService', () => {
  it('issues and verifies a signed media token', () => {
    const service = new MediaSigningService('test-secret-0123456789-test-secret-0123456789');

    const issued = service.issueToken({
      fileId: 'file-123',
      objectKey: 'media/sha256/ab/cd/hash.jpg',
      disposition: 'attachment',
      expiresInSeconds: 300,
      nowMs: Date.UTC(2026, 1, 6, 12, 0, 0)
    });

    const verified = service.verifyToken(issued.token, Date.UTC(2026, 1, 6, 12, 1, 0));
    assert.ok(verified);
    assert.strictEqual(verified?.file_id, 'file-123');
    assert.strictEqual(verified?.object_key, 'media/sha256/ab/cd/hash.jpg');
    assert.strictEqual(verified?.disposition, 'attachment');
  });

  it('rejects tampered token signatures', () => {
    const service = new MediaSigningService('test-secret-0123456789-test-secret-0123456789');

    const issued = service.issueToken({
      fileId: 'file-123',
      objectKey: 'media/sha256/ab/cd/hash.jpg',
      expiresInSeconds: 300
    });

    const tampered = `${issued.token.slice(0, -1)}x`;
    const verified = service.verifyToken(tampered);
    assert.strictEqual(verified, null);
  });

  it('rejects expired tokens', () => {
    const service = new MediaSigningService('test-secret-0123456789-test-secret-0123456789');

    const issued = service.issueToken({
      fileId: 'file-123',
      objectKey: 'media/sha256/ab/cd/hash.jpg',
      expiresInSeconds: 120,
      nowMs: Date.UTC(2026, 1, 6, 12, 0, 0)
    });

    const verified = service.verifyToken(issued.token, Date.UTC(2026, 1, 6, 12, 5, 0));
    assert.strictEqual(verified, null);
  });
});
