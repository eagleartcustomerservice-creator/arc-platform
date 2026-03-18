import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { applyColorStageRgb16 } from '../../src/services/efosColorStage.js';

describe('efosColorStage', () => {
  const identityConfig = { mode: 'identity' as const, policy_hash: 'abc123' };
  const matrixConfig = { mode: 'matrix_v1' as const, policy_hash: 'def456' };

  it('identity mode returns the SAME reference (not a copy)', () => {
    const strip = new Uint16Array([100, 200, 300, 400, 500, 600]);
    const result = applyColorStageRgb16(strip, 2, 1, identityConfig);
    assert.equal(result, strip, 'should be the same object reference');
  });

  it('identity mode: output equals input for known data', () => {
    const strip = new Uint16Array([0, 65535, 32768, 1, 2, 3]);
    const result = applyColorStageRgb16(strip, 2, 1, identityConfig);
    assert.deepEqual(result, new Uint16Array([0, 65535, 32768, 1, 2, 3]));
  });

  it('matrix_v1 mode returns Uint16Array (placeholder, currently identity)', () => {
    const strip = new Uint16Array([10, 20, 30]);
    const result = applyColorStageRgb16(strip, 1, 1, matrixConfig);
    assert.ok(result instanceof Uint16Array);
    assert.deepEqual(result, new Uint16Array([10, 20, 30]));
  });

  it('unknown mode throws Error', () => {
    const strip = new Uint16Array([1, 2, 3]);
    const badConfig = { mode: 'unknown_mode' as any, policy_hash: 'x' };
    assert.throws(
      () => applyColorStageRgb16(strip, 1, 1, badConfig),
      (err: Error) => {
        assert.ok(err instanceof Error);
        assert.match(err.message, /Unknown color stage mode/);
        return true;
      },
    );
  });

  it('handles 1x1 strip (3 values = 1 pixel RGB)', () => {
    const strip = new Uint16Array([1000, 2000, 3000]);
    const result = applyColorStageRgb16(strip, 1, 1, identityConfig);
    assert.equal(result.length, 3);
    assert.deepEqual(result, new Uint16Array([1000, 2000, 3000]));
  });

  it('handles multi-row strip', () => {
    // 2 pixels wide, 3 rows = 2*3*3 = 18 values
    const strip = new Uint16Array(18);
    for (let i = 0; i < 18; i++) strip[i] = i * 100;

    const result = applyColorStageRgb16(strip, 2, 3, identityConfig);
    assert.equal(result.length, 18);
    assert.equal(result[0], 0);
    assert.equal(result[17], 1700);
  });
});
