/**
 * CmmTransformCache tests
 *
 * Uses a synchronous stub adapter so tests run without the native addon.
 *
 * Coverage:
 *   1  Cache miss → buildTransform called, entry stored
 *   2  Cache hit  → buildTransform NOT called again, use_count incremented
 *   3  has() reflects live state
 *   4  LRU eviction when maxEntries exceeded
 *   5  TTL eviction: entries idle too long are freed
 *   6  freeAll: all handles freed, map cleared
 *   7  activeShas diagnostic
 *   8  size property
 *   9  Channel keys and out_channels propagated from colorInputs
 *  10  Multiple distinct sha256s coexist independently
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  CmmTransformCache,
} from '../../src/efos/worker/cmm_transform_cache.js';
import type {
  CmmBuildAdapter,
  CmmWorkerSession,
  CmmAdapterHandle,
  AdapterTransformSpec,
} from '../../src/efos/worker/cmm_transform_cache.js';
import type { ColorTransformInputsV1 } from '../../src/efos/cmm/types.js';
import { deepCanonicalStringify, sha256Hex } from '../../src/lib/canonical_json.js';

// ── Stub adapter ─────────────────────────────────────────────────────────────

class StubAdapter implements CmmBuildAdapter {
  builds = 0;
  frees  = 0;
  readonly freed: string[] = [];

  async buildTransform(args: {
    session:          CmmWorkerSession;
    spec:             AdapterTransformSpec;
    loadProfileBytes: (sha: string) => Promise<Uint8Array>;
  }): Promise<CmmAdapterHandle> {
    this.builds++;
    return {
      transform_id:    `xform_${this.builds}`,
      transform_sha256: randomUUID(),
      channel_keys:    args.spec.channel_keys,
      _native:         { _id: this.builds },
    };
  }

  freeTransform(h: CmmAdapterHandle): void {
    this.frees++;
    this.freed.push(h.transform_id);
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

const STUB_SESSION: CmmWorkerSession = {
  session_id: 'test-session',
  engine: { name: 'stub', version: '0' },
};

const NOP_LOAD = async (_sha: string): Promise<Uint8Array> => new Uint8Array([1, 2, 3]);

function makeColorInputs(overrides?: Partial<ColorTransformInputsV1>): ColorTransformInputsV1 {
  return {
    schema_version:             1,
    source_profile_sha256:      'a'.repeat(64),
    device_profile_sha256:      'b'.repeat(64),
    device_link_profile_sha256: null,
    intent:                     'relative_colorimetric',
    black_point_compensation:   true,
    white_point_adaptation:     'bradford',
    channelset_ref: {
      channelset_id:    'cs_test01',
      channelset_sha256: 'c'.repeat(64),
    },
    out_channels: 12,
    channel_keys: ['C', 'LC', 'M', 'LM', 'Y', 'GY', 'LGY', 'O', 'G', 'V', 'PK', 'MK'],
    ...overrides,
  };
}

function makeTransformSha256(inputs: ColorTransformInputsV1): string {
  return sha256Hex(deepCanonicalStringify(inputs));
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('CmmTransformCache', () => {

  it('1 — cache miss: buildTransform is called and entry is stored', async () => {
    const adapter = new StubAdapter();
    const cache   = new CmmTransformCache(adapter);
    const inputs  = makeColorInputs();
    const sha     = makeTransformSha256(inputs);

    const entry = await cache.getOrCreate({
      session: STUB_SESSION, transform_spec_sha256: sha,
      colorInputs: inputs, loadProfileBytes: NOP_LOAD,
    });

    assert.equal(adapter.builds, 1);
    assert.equal(cache.size, 1);
    assert.equal(entry.transform_spec_sha256, sha);
    assert.equal(entry.use_count, 1);
  });

  it('2 — cache hit: buildTransform not called again, use_count incremented', async () => {
    const adapter = new StubAdapter();
    const cache   = new CmmTransformCache(adapter);
    const inputs  = makeColorInputs();
    const sha     = makeTransformSha256(inputs);
    const args    = { session: STUB_SESSION, transform_spec_sha256: sha, colorInputs: inputs, loadProfileBytes: NOP_LOAD };

    const e1 = await cache.getOrCreate(args);
    const e2 = await cache.getOrCreate(args);

    assert.equal(adapter.builds, 1, 'should build only once');
    assert.strictEqual(e1, e2, 'same object reference on hit');
    assert.equal(e2.use_count, 2);
    assert.equal(cache.size, 1);
  });

  it('3 — has() reflects live state', async () => {
    const adapter = new StubAdapter();
    const cache   = new CmmTransformCache(adapter);
    const inputs  = makeColorInputs();
    const sha     = makeTransformSha256(inputs);

    assert.equal(cache.has(sha), false, 'not yet in cache');

    await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: sha, colorInputs: inputs, loadProfileBytes: NOP_LOAD });

    assert.equal(cache.has(sha), true, 'now in cache');

    cache.freeAll();
    assert.equal(cache.has(sha), false, 'cleared after freeAll');
  });

  it('4 — LRU eviction when maxEntries exceeded', async () => {
    const adapter = new StubAdapter();
    const cache   = new CmmTransformCache(adapter, 2, 999_999);  // maxEntries=2, long TTL
    const build = (suffix: string) => {
      const inputs = makeColorInputs({ source_profile_sha256: suffix.padEnd(64, '0') });
      const sha    = makeTransformSha256(inputs);
      return { inputs, sha };
    };

    const a = build('aaa');
    const b = build('bbb');
    const c = build('ccc');

    await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: a.sha, colorInputs: a.inputs, loadProfileBytes: NOP_LOAD });
    await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: b.sha, colorInputs: b.inputs, loadProfileBytes: NOP_LOAD });

    // Access 'a' again to make 'b' the least-recently-used
    await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: a.sha, colorInputs: a.inputs, loadProfileBytes: NOP_LOAD });

    // Adding 'c' should evict 'b' (LRU)
    await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: c.sha, colorInputs: c.inputs, loadProfileBytes: NOP_LOAD });

    assert.equal(cache.size, 2, 'should stay at maxEntries=2');
    assert.equal(cache.has(a.sha), true,  'a should survive (recently used)');
    assert.equal(cache.has(b.sha), false, 'b should be evicted (LRU)');
    assert.equal(cache.has(c.sha), true,  'c should be present (just added)');
    assert.equal(adapter.frees, 1, 'exactly one entry freed');

    cache.freeAll();
  });

  it('5 — TTL eviction: idle entries freed on next getOrCreate', async () => {
    const adapter = new StubAdapter();
    const cache   = new CmmTransformCache(adapter, 64, 1);  // 1ms TTL

    const a = (() => {
      const inputs = makeColorInputs({ source_profile_sha256: 'aaaa'.padEnd(64, '0') });
      return { inputs, sha: makeTransformSha256(inputs) };
    })();

    await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: a.sha, colorInputs: a.inputs, loadProfileBytes: NOP_LOAD });
    assert.equal(cache.size, 1);

    // Wait for TTL to expire
    await new Promise(r => setTimeout(r, 5));

    // Trigger eviction via a getOrCreate for a new entry
    const b = (() => {
      const inputs = makeColorInputs({ source_profile_sha256: 'bbbb'.padEnd(64, '0') });
      return { inputs, sha: makeTransformSha256(inputs) };
    })();
    await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: b.sha, colorInputs: b.inputs, loadProfileBytes: NOP_LOAD });

    assert.equal(cache.has(a.sha), false, 'TTL-expired entry should be gone');
    assert.equal(adapter.frees, 1, 'expired entry should have been freed');

    cache.freeAll();
  });

  it('6 — freeAll: all handles freed, map cleared', async () => {
    const adapter = new StubAdapter();
    const cache   = new CmmTransformCache(adapter);

    for (let i = 0; i < 3; i++) {
      const inputs = makeColorInputs({ source_profile_sha256: String(i).padEnd(64, '0') });
      const sha    = makeTransformSha256(inputs);
      await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: sha, colorInputs: inputs, loadProfileBytes: NOP_LOAD });
    }

    assert.equal(cache.size, 3);
    cache.freeAll();
    assert.equal(cache.size, 0);
    assert.equal(adapter.frees, 3);
  });

  it('7 — activeShas returns all current keys', async () => {
    const adapter = new StubAdapter();
    const cache   = new CmmTransformCache(adapter);

    const shas: string[] = [];
    for (let i = 0; i < 3; i++) {
      const inputs = makeColorInputs({ source_profile_sha256: String(i).padEnd(64, '0') });
      const sha    = makeTransformSha256(inputs);
      shas.push(sha);
      await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: sha, colorInputs: inputs, loadProfileBytes: NOP_LOAD });
    }

    const active = cache.activeShas;
    assert.equal(active.length, 3);
    for (const sha of shas) {
      assert.ok(active.includes(sha), `${sha.slice(0, 8)}… should be in activeShas`);
    }

    cache.freeAll();
  });

  it('8 — size property tracks map correctly', async () => {
    const adapter = new StubAdapter();
    const cache   = new CmmTransformCache(adapter);
    assert.equal(cache.size, 0);

    const inputsA = makeColorInputs({ source_profile_sha256: 'a'.repeat(64) });
    const shaA    = makeTransformSha256(inputsA);
    await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: shaA, colorInputs: inputsA, loadProfileBytes: NOP_LOAD });
    assert.equal(cache.size, 1);

    const inputsB = makeColorInputs({ source_profile_sha256: 'b'.repeat(64) });
    const shaB    = makeTransformSha256(inputsB);
    await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: shaB, colorInputs: inputsB, loadProfileBytes: NOP_LOAD });
    assert.equal(cache.size, 2);

    cache.freeAll();
    assert.equal(cache.size, 0);
  });

  it('9 — entry channel_keys and out_channels come from colorInputs', async () => {
    const adapter = new StubAdapter();
    const cache   = new CmmTransformCache(adapter);
    const keys    = ['C', 'M', 'Y', 'K'];
    const inputs  = makeColorInputs({ channel_keys: keys, out_channels: 4 });
    const sha     = makeTransformSha256(inputs);

    const entry = await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: sha, colorInputs: inputs, loadProfileBytes: NOP_LOAD });

    assert.deepEqual(entry.channel_keys, keys);
    assert.equal(entry.out_channels, 4);

    cache.freeAll();
  });

  it('10 — two distinct sha256s coexist independently', async () => {
    const adapter = new StubAdapter();
    const cache   = new CmmTransformCache(adapter);

    const inputsA = makeColorInputs({ source_profile_sha256: 'a'.repeat(64) });
    const shaA    = makeTransformSha256(inputsA);
    const inputsB = makeColorInputs({ source_profile_sha256: 'b'.repeat(64) });
    const shaB    = makeTransformSha256(inputsB);

    const eA = await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: shaA, colorInputs: inputsA, loadProfileBytes: NOP_LOAD });
    const eB = await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: shaB, colorInputs: inputsB, loadProfileBytes: NOP_LOAD });

    assert.notStrictEqual(eA, eB, 'distinct entries');
    assert.notEqual(eA.handle.transform_id, eB.handle.transform_id);
    assert.equal(adapter.builds, 2);

    // Hitting A again doesn't re-build B
    await cache.getOrCreate({ session: STUB_SESSION, transform_spec_sha256: shaA, colorInputs: inputsA, loadProfileBytes: NOP_LOAD });
    assert.equal(adapter.builds, 2, 'no extra build');

    cache.freeAll();
    assert.equal(adapter.frees, 2);
  });

});
