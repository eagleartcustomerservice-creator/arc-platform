import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { kernelHashV1, sha256, sha256buf, PROOF_ENCODER_SPEC } from '../../../src/cms/kernel/kernelHash.ts';

describe('kernelHashV1', () => {
  const baseInput = {
    pipelineVersion: 'cms_kernel_v1',
    colorSpecId: 'cspec_123',
    metricsPackId: 'mpack_456',
    outputProfileRef: 'srgb',
    renderKind: 'proof' as const,
    encoderSpec: PROOF_ENCODER_SPEC,
  };

  it('returns a 64-char hex sha256', () => {
    const h = kernelHashV1(baseInput);
    assert.match(h, /^[a-f0-9]{64}$/);
  });

  it('is deterministic (same input → same hash)', () => {
    const h1 = kernelHashV1(baseInput);
    const h2 = kernelHashV1(baseInput);
    assert.equal(h1, h2);
  });

  it('changes when pipelineVersion changes', () => {
    const h1 = kernelHashV1(baseInput);
    const h2 = kernelHashV1({ ...baseInput, pipelineVersion: 'cms_kernel_v2' });
    assert.notEqual(h1, h2);
  });

  it('changes when colorSpecId changes', () => {
    const h1 = kernelHashV1(baseInput);
    const h2 = kernelHashV1({ ...baseInput, colorSpecId: 'cspec_999' });
    assert.notEqual(h1, h2);
  });

  it('changes when colorSpecId is null vs string', () => {
    const h1 = kernelHashV1(baseInput);
    const h2 = kernelHashV1({ ...baseInput, colorSpecId: null });
    assert.notEqual(h1, h2);
  });

  it('changes when metricsPackId changes', () => {
    const h1 = kernelHashV1(baseInput);
    const h2 = kernelHashV1({ ...baseInput, metricsPackId: null });
    assert.notEqual(h1, h2);
  });

  it('changes when outputProfileRef changes', () => {
    const h1 = kernelHashV1(baseInput);
    const h2 = kernelHashV1({ ...baseInput, outputProfileRef: 'p3' });
    assert.notEqual(h1, h2);
  });

  it('changes when renderKind changes', () => {
    const h1 = kernelHashV1(baseInput);
    const h2 = kernelHashV1({ ...baseInput, renderKind: 'final' });
    assert.notEqual(h1, h2);
  });

  it('changes when encoderSpec changes', () => {
    const h1 = kernelHashV1(baseInput);
    const h2 = kernelHashV1({ ...baseInput, encoderSpec: 'tiff:deflate:8bit' });
    assert.notEqual(h1, h2);
  });

  it('null colorSpecId and metricsPackId produce stable hash', () => {
    const input = { ...baseInput, colorSpecId: null, metricsPackId: null };
    const h1 = kernelHashV1(input);
    const h2 = kernelHashV1(input);
    assert.equal(h1, h2);
    assert.match(h1, /^[a-f0-9]{64}$/);
  });
});

describe('sha256', () => {
  it('returns 64-char hex for a string', () => {
    const h = sha256('hello');
    assert.match(h, /^[a-f0-9]{64}$/);
  });

  it('is deterministic', () => {
    assert.equal(sha256('test'), sha256('test'));
  });

  it('different input → different hash', () => {
    assert.notEqual(sha256('a'), sha256('b'));
  });
});

describe('sha256buf', () => {
  it('returns 64-char hex for a buffer', () => {
    const h = sha256buf(Buffer.from('hello'));
    assert.match(h, /^[a-f0-9]{64}$/);
  });

  it('matches sha256 for same content', () => {
    const content = 'test data';
    assert.equal(sha256buf(Buffer.from(content)), sha256(content));
  });
});

describe('PROOF_ENCODER_SPEC', () => {
  it('is the expected string constant', () => {
    assert.equal(PROOF_ENCODER_SPEC, 'tiff:lzw:predictor_horizontal:16bit');
  });
});
