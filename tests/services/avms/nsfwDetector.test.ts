import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { NSFWDetector } from '../../../dist-app/src/services/avms/nsfwDetector.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

before(() => {
  delete process.env.AVMS_NSFW_API_URL;
});

describe('NSFWDetector', () => {
  it('stub fallback returns low score when no API configured', async () => {
    const detector = new NSFWDetector(silent);
    const result = await detector.scanImage('/tmp/fake-image.png');
    assert.equal(result.nsfwScore, 0.05);
    assert.equal(result.source, 'stub');
    assert.deepEqual(result.categories, {});
  });

  it('isConfigured returns false when no env var', () => {
    const detector = new NSFWDetector(silent);
    assert.equal(detector.isConfigured(), false);
  });

  it('scan returns valid NSFWResult shape', async () => {
    const detector = new NSFWDetector(silent);
    const result = await detector.scanImage('/tmp/fake-image.png');
    assert.ok('nsfwScore' in result);
    assert.ok('categories' in result);
    assert.ok('source' in result);
    assert.equal(typeof result.nsfwScore, 'number');
    assert.equal(typeof result.categories, 'object');
    assert.ok(result.source === 'api' || result.source === 'stub');
  });
});
