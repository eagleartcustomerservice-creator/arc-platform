/**
 * Buffer pool tests
 *
 * Verifies: acquire/release cycle, pool reuse, geometry isolation,
 * maxPerKey cap, clear(), diagnostics.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { StripBufferPool } from '../../src/efos/cmm/buffer_pool.js';

describe('StripBufferPool', () => {

  it('1 — acquire returns N planes of correct length', () => {
    const pool   = new StripBufferPool();
    const planes = pool.acquire(100, 8, 4);
    assert.equal(planes.length, 4);
    for (const p of planes) {
      assert.ok(p instanceof Float32Array);
      assert.equal(p.length, 100 * 8);
    }
  });

  it('2 — release then acquire returns same allocation (pool reuse)', () => {
    const pool   = new StripBufferPool();
    const planes = pool.acquire(64, 4, 3);
    const p0ref  = planes[0];
    pool.release(64, 4, 3, planes);

    const planes2 = pool.acquire(64, 4, 3);
    // Same Float32Array object should be reused
    assert.strictEqual(planes2[0], p0ref);
  });

  it('3 — geometry isolation: different keys do not share', () => {
    const pool  = new StripBufferPool();
    const a     = pool.acquire(10, 2, 4);
    const b     = pool.acquire(20, 2, 4);  // different w
    assert.notEqual(a[0]!.length, b[0]!.length);
    assert.equal(a[0]!.length, 10 * 2);
    assert.equal(b[0]!.length, 20 * 2);
  });

  it('4 — maxPerKey cap prevents unbounded growth', () => {
    const pool = new StripBufferPool(2);   // max 2 per geometry

    // Acquire 4 sets and release all
    const sets = Array.from({ length: 4 }, () => pool.acquire(10, 2, 3));
    for (const s of sets) pool.release(10, 2, 3, s);

    // Only 2 should be retained
    assert.equal(pool.totalPooled, 2);
  });

  it('5 — keyCount and totalPooled diagnostics', () => {
    const pool = new StripBufferPool();

    // Each acquire pops from the pool (or creates fresh), release pushes back.
    // After 2 releases to key 10x2x4 with an acquire between them, pool has 1.
    // After 1 release to key 20x4x4, pool has 1.  Total = 2.
    pool.release(10, 2, 4, pool.acquire(10, 2, 4));
    pool.release(20, 4, 4, pool.acquire(20, 4, 4));
    pool.release(10, 2, 4, pool.acquire(10, 2, 4));

    assert.equal(pool.keyCount, 2);
    assert.equal(pool.totalPooled, 2);
  });

  it('6 — clear() drains all pooled buffers', () => {
    const pool = new StripBufferPool();
    pool.release(8, 8, 4, pool.acquire(8, 8, 4));
    pool.release(8, 8, 4, pool.acquire(8, 8, 4));

    assert.ok(pool.totalPooled > 0);
    pool.clear();
    assert.equal(pool.totalPooled, 0);
    assert.equal(pool.keyCount, 0);
  });

  it('7 — wrong channel count on release discards silently', () => {
    const pool   = new StripBufferPool();
    const planes = pool.acquire(8, 8, 4);
    // Release with wrong channel count — should discard, not throw
    pool.release(8, 8, 3, planes);   // channels=3 but planes.length=4
    assert.equal(pool.totalPooled, 0);
  });

});
