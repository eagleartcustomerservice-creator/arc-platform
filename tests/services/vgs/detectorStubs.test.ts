/**
 *  1. style detector returns valid shape
 *  2. AI content detector returns valid shape
 *  3. deepfake detector returns valid shape
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { StyleDetector } from '../../../dist-app/src/services/vgs/styleDetector.js';
import { AIContentDetector } from '../../../dist-app/src/services/vgs/aiContentDetector.js';
import { DeepfakeDetector } from '../../../dist-app/src/services/vgs/deepfakeDetector.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

describe('VGS Detector Stubs', () => {
  it('1. style detector returns valid shape', async () => {
    const d = new StyleDetector(silent);
    const r = await d.detectStyle('/tmp/test.png');
    assert.ok(Array.isArray(r.detections));
    assert.equal(r.source, 'stub');
    assert.equal(typeof r.highestSimilarity, 'number');
  });

  it('2. AI content detector returns valid shape', async () => {
    const d = new AIContentDetector(silent);
    const r = await d.detectAIContent('/tmp/test.png');
    assert.equal(typeof r.aiProbability, 'number');
    assert.equal(typeof r.humanProbability, 'number');
    assert.equal(r.source, 'stub');
  });

  it('3. deepfake detector returns valid shape', async () => {
    const d = new DeepfakeDetector(silent);
    const r = await d.detectDeepfake('/tmp/test.png');
    assert.equal(typeof r.isSynthetic, 'boolean');
    assert.equal(typeof r.confidence, 'number');
    assert.equal(r.source, 'stub');
  });
});
