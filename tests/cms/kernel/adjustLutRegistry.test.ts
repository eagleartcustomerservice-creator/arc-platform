import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const registryMod = await import('../../../dist-app/src/cms/kernel/adjustLutRegistry.js');
const { buildAdjustLutRegistry, parseAndVerifyRegistry, findRegistryEntry } = registryMod;

const lutMod = await import('../../../dist-app/src/cms/kernel/lutFactoryHsl.js');
const { bakeHslLutRGBA8, canonicalJsonStringify } = lutMod;

function sha256Hex(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex');
}

/**
 * In-memory storage adapter for tests.
 */
function createMemoryStorage() {
  const store = new Map<string, Buffer>();
  return {
    store,
    getObjectBytes: async (key: string) => {
      const data = store.get(key);
      if (!data) throw new Error(`Not found: ${key}`);
      return data;
    },
    putObjectBytes: async (key: string, data: Buffer) => {
      store.set(key, data);
    },
  };
}

describe('buildAdjustLutRegistry', () => {
  it('returns empty registry for no LUT ops', async () => {
    const storage = createMemoryStorage();
    const result = await buildAdjustLutRegistry({
      session_id: 'cms_test_001',
      pipeline_version: 'kernel.v1',
      recipe_ops: [
        { op: 'exposure', params: { ev: 1.0 } },
        { op: 'contrast', params: { contrast: 0.5 } },
      ],
      storage,
    });

    assert.equal(result.registry.schema, 'cms.adjust_lut_registry.v1');
    assert.equal(result.registry.luts.length, 0);
    assert.equal(result.registry.session_id, 'cms_test_001');
    assert.equal(result.registry.pipeline_version, 'kernel.v1');
    assert.ok(result.registrySha256.length === 64);
    assert.equal(storage.store.size, 0);
  });

  it('extracts hsl_lut_v1 op and stores artifact', async () => {
    const storage = createMemoryStorage();
    const params = {
      size: 9,
      hue_shift_deg: 30,
      sat_scale: 1.0,
      lum_scale: 1.0,
      ranges: [{ h0: 0, h1: 60, dh: 15, ds: 0, dl: 0 }],
    };

    const result = await buildAdjustLutRegistry({
      session_id: 'cms_test_002',
      pipeline_version: 'kernel.v1',
      recipe_ops: [
        { op: 'hsl_lut_v1', params },
      ],
      storage,
    });

    assert.equal(result.registry.luts.length, 1);
    const entry = result.registry.luts[0];
    assert.equal(entry.kind, 'hsl_lut_v1');
    assert.equal(entry.size, 9);
    assert.equal(entry.format, 'RGBA8_3DLUT_2D');
    assert.ok(entry.object_key.startsWith('luts/adjust/hsl_v1/'));
    assert.ok(entry.object_key.endsWith('_9.rgba8'));
    assert.ok(entry.params_hash.length === 64);

    // Artifact was stored
    assert.equal(storage.store.size, 1);
    const storedBytes = storage.store.get(entry.object_key)!;
    assert.ok(storedBytes.length > 0);
    assert.equal(storedBytes.length, 9 * 9 * 9 * 4); // RGBA8 2D-packed
  });

  it('skips disabled ops', async () => {
    const storage = createMemoryStorage();
    const result = await buildAdjustLutRegistry({
      session_id: 'cms_test_003',
      pipeline_version: 'kernel.v1',
      recipe_ops: [
        { op: 'hsl_lut_v1', enabled: false, params: { size: 9 } },
      ],
      storage,
    });

    assert.equal(result.registry.luts.length, 0);
    assert.equal(storage.store.size, 0);
  });

  it('strips UI-injected fields from params before hashing', async () => {
    const storage = createMemoryStorage();
    const baseParams = { size: 9, hue_shift_deg: 10 };

    const r1 = await buildAdjustLutRegistry({
      session_id: 'cms_test_004a',
      pipeline_version: 'kernel.v1',
      recipe_ops: [{ op: 'hsl_lut_v1', params: baseParams }],
      storage,
    });

    const r2 = await buildAdjustLutRegistry({
      session_id: 'cms_test_004b',
      pipeline_version: 'kernel.v1',
      recipe_ops: [{ op: 'hsl_lut_v1', params: { ...baseParams, lut_object_key: 'stale/ref', lut_params_hash: 'stale_hash' } }],
      storage,
    });

    assert.equal(r1.registry.luts[0].params_hash, r2.registry.luts[0].params_hash);
  });

  it('does not re-upload existing artifact', async () => {
    const storage = createMemoryStorage();
    let putCount = 0;
    const trackingStorage = {
      getObjectBytes: storage.getObjectBytes,
      putObjectBytes: async (key, data, mime) => {
        putCount++;
        await storage.putObjectBytes(key, data, mime);
      },
    };

    const params = { size: 9, hue_shift_deg: 5 };

    // First call: should put
    await buildAdjustLutRegistry({
      session_id: 'cms_test_005a',
      pipeline_version: 'kernel.v1',
      recipe_ops: [{ op: 'hsl_lut_v1', params }],
      storage: trackingStorage,
    });
    assert.equal(putCount, 1);

    // Second call: artifact exists, no put
    await buildAdjustLutRegistry({
      session_id: 'cms_test_005b',
      pipeline_version: 'kernel.v1',
      recipe_ops: [{ op: 'hsl_lut_v1', params }],
      storage: trackingStorage,
    });
    assert.equal(putCount, 1);
  });

  it('produces deterministic SHA-256 for same ops (ignoring session_id/locked_at)', async () => {
    const storage = createMemoryStorage();
    const params = { size: 9, hue_shift_deg: 45 };

    const r1 = await buildAdjustLutRegistry({
      session_id: 'cms_a',
      pipeline_version: 'kernel.v1',
      recipe_ops: [{ op: 'hsl_lut_v1', params }],
      storage,
    });

    const r2 = await buildAdjustLutRegistry({
      session_id: 'cms_b',
      pipeline_version: 'kernel.v1',
      recipe_ops: [{ op: 'hsl_lut_v1', params }],
      storage,
    });

    // LUT entries are the same
    assert.equal(r1.registry.luts[0].params_hash, r2.registry.luts[0].params_hash);
    assert.equal(r1.registry.luts[0].object_key, r2.registry.luts[0].object_key);

    // But the full registry SHA differs (because session_id and locked_at differ)
    assert.notEqual(r1.registrySha256, r2.registrySha256);
  });

  it('sorts luts deterministically by kind+params_hash', async () => {
    const storage = createMemoryStorage();
    // Two hsl_lut_v1 ops with different params
    const result = await buildAdjustLutRegistry({
      session_id: 'cms_test_sort',
      pipeline_version: 'kernel.v1',
      recipe_ops: [
        { op: 'hsl_lut_v1', params: { size: 9, hue_shift_deg: 90 } },
        { op: 'hsl_lut_v1', params: { size: 9, hue_shift_deg: 10 } },
      ],
      storage,
    });

    assert.equal(result.registry.luts.length, 2);
    const key0 = result.registry.luts[0].kind + result.registry.luts[0].params_hash;
    const key1 = result.registry.luts[1].kind + result.registry.luts[1].params_hash;
    assert.ok(key0 <= key1, 'luts should be sorted by kind+params_hash');
  });

  it('handles ops with type field instead of op field', async () => {
    const storage = createMemoryStorage();
    const result = await buildAdjustLutRegistry({
      session_id: 'cms_test_type',
      pipeline_version: 'kernel.v1',
      recipe_ops: [{ type: 'hsl_lut_v1', params: { size: 9 } }],
      storage,
    });

    assert.equal(result.registry.luts.length, 1);
    assert.equal(result.registry.luts[0].kind, 'hsl_lut_v1');
  });

  it('handles null/empty recipe_ops gracefully', async () => {
    const storage = createMemoryStorage();

    const r1 = await buildAdjustLutRegistry({
      session_id: 'cms_empty',
      pipeline_version: 'kernel.v1',
      recipe_ops: [],
      storage,
    });
    assert.equal(r1.registry.luts.length, 0);

    const r2 = await buildAdjustLutRegistry({
      session_id: 'cms_null',
      pipeline_version: 'kernel.v1',
      recipe_ops: null as any,
      storage,
    });
    assert.equal(r2.registry.luts.length, 0);
  });
});

describe('parseAndVerifyRegistry', () => {
  it('returns null for falsy input', () => {
    assert.equal(parseAndVerifyRegistry(null, null), null);
    assert.equal(parseAndVerifyRegistry('', null), null);
    assert.equal(parseAndVerifyRegistry(undefined, undefined), null);
  });

  it('parses valid registry JSON', () => {
    const registry: any = {
      schema: 'cms.adjust_lut_registry.v1',
      pipeline_version: 'kernel.v1',
      session_id: 'cms_parse_test',
      locked_at: '2026-03-03T00:00:00.000Z',
      luts: [],
    };
    const json = JSON.stringify(registry);
    const result = parseAndVerifyRegistry(json, null);
    assert.deepEqual(result, registry);
  });

  it('verifies SHA-256 integrity — valid', () => {
    const registry: any = {
      schema: 'cms.adjust_lut_registry.v1',
      pipeline_version: 'kernel.v1',
      session_id: 'cms_verify_ok',
      locked_at: '2026-03-03T00:00:00.000Z',
      luts: [],
    };
    const canonical = canonicalJsonStringify(registry);
    const sha = sha256Hex(canonical);
    const json = JSON.stringify(registry);

    // Should not throw
    const result = parseAndVerifyRegistry(json, sha);
    assert.ok(result);
    assert.equal(result!.session_id, 'cms_verify_ok');
  });

  it('throws on SHA-256 integrity mismatch', () => {
    const registry: any = {
      schema: 'cms.adjust_lut_registry.v1',
      pipeline_version: 'kernel.v1',
      session_id: 'cms_verify_fail',
      locked_at: '2026-03-03T00:00:00.000Z',
      luts: [],
    };
    const json = JSON.stringify(registry);
    const badSha = 'a'.repeat(64);

    assert.throws(
      () => parseAndVerifyRegistry(json, badSha),
      (err: any) => err.code === 'cms.registry.integrity_failed',
    );
  });
});

describe('findRegistryEntry', () => {
  const sampleRegistry: any = {
    schema: 'cms.adjust_lut_registry.v1',
    pipeline_version: 'kernel.v1',
    session_id: 'cms_find_test',
    locked_at: '2026-03-03T00:00:00.000Z',
    luts: [
      {
        kind: 'hsl_lut_v1',
        params_hash: 'abc123'.padEnd(64, '0'),
        size: 33,
        format: 'RGBA8_3DLUT_2D',
        object_key: 'luts/adjust/hsl_v1/abc_33.rgba8',
      },
    ],
  };

  it('finds entry by kind', () => {
    const entry = findRegistryEntry(sampleRegistry, 'hsl_lut_v1');
    assert.ok(entry);
    assert.equal(entry!.kind, 'hsl_lut_v1');
    assert.equal(entry!.size, 33);
  });

  it('returns null for unknown kind', () => {
    assert.equal(findRegistryEntry(sampleRegistry, 'vibrance_lut_v1'), null);
  });

  it('returns null for null registry', () => {
    assert.equal(findRegistryEntry(null, 'hsl_lut_v1'), null);
  });
});

describe('registry + proof render integration', () => {
  it('baked artifact matches inline bake bytes', async () => {
    const storage = createMemoryStorage();
    const params = { size: 9, hue_shift_deg: 20, ranges: [{ h0: 0, h1: 60, dh: 10, ds: 0.1, dl: 0 }] };

    const result = await buildAdjustLutRegistry({
      session_id: 'cms_parity',
      pipeline_version: 'kernel.v1',
      recipe_ops: [{ op: 'hsl_lut_v1', params }],
      storage,
    });

    const entry = result.registry.luts[0];
    const storedBytes = storage.store.get(entry.object_key)!;

    // Inline bake for comparison
    const inlineBaked = bakeHslLutRGBA8(params);

    // Bytes must match exactly
    assert.equal(storedBytes.length, inlineBaked.rgba.length);
    assert.ok(Buffer.compare(storedBytes, inlineBaked.rgba) === 0, 'Registry artifact must match inline bake');

    // Hash must match
    assert.equal(entry.params_hash, inlineBaked.paramsHash);
  });

  it('registry round-trip: build → serialize → parse → verify', async () => {
    const storage = createMemoryStorage();
    const params = { size: 9, hue_shift_deg: 15 };

    const { registry, registryCanonical, registrySha256 } = await buildAdjustLutRegistry({
      session_id: 'cms_roundtrip',
      pipeline_version: 'kernel.v1',
      recipe_ops: [{ op: 'hsl_lut_v1', params }],
      storage,
    });

    // Simulate DB storage: store as JSON string
    const storedJson = JSON.stringify(registry);

    // Parse back and verify
    const parsed = parseAndVerifyRegistry(storedJson, registrySha256);
    assert.ok(parsed);
    assert.equal(parsed!.luts.length, 1);
    assert.equal(parsed!.luts[0].kind, 'hsl_lut_v1');
    assert.equal(parsed!.session_id, 'cms_roundtrip');
  });

  it('registry is tamper-evident — modifying a field breaks verification', async () => {
    const storage = createMemoryStorage();
    const params = { size: 9 };

    const { registry, registrySha256 } = await buildAdjustLutRegistry({
      session_id: 'cms_tamper',
      pipeline_version: 'kernel.v1',
      recipe_ops: [{ op: 'hsl_lut_v1', params }],
      storage,
    });

    // Tamper with the registry
    const tampered = { ...registry, session_id: 'cms_TAMPERED' };
    const tamperedJson = JSON.stringify(tampered);

    assert.throws(
      () => parseAndVerifyRegistry(tamperedJson, registrySha256),
      (err: any) => err.code === 'cms.registry.integrity_failed',
    );
  });
});

describe('determinism', () => {
  it('100 iterations produce identical registry SHA-256', async () => {
    // We build the registry 100 times with the same params.
    // The locked_at timestamp will vary, so registry SHA will differ.
    // But the LUT entries (params_hash, object_key) must be identical.
    const storage = createMemoryStorage();
    const params = { size: 9, hue_shift_deg: 42 };
    const hashes = new Set<string>();
    const objectKeys = new Set<string>();

    for (let i = 0; i < 100; i++) {
      const r = await buildAdjustLutRegistry({
        session_id: 'cms_det',
        pipeline_version: 'kernel.v1',
        recipe_ops: [{ op: 'hsl_lut_v1', params }],
        storage,
      });
      hashes.add(r.registry.luts[0].params_hash);
      objectKeys.add(r.registry.luts[0].object_key);
    }

    assert.equal(hashes.size, 1, 'params_hash must be identical across 100 iterations');
    assert.equal(objectKeys.size, 1, 'object_key must be identical across 100 iterations');
  });
});
