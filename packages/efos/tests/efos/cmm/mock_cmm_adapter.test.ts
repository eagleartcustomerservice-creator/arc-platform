/**
 * MockCmmAdapter + CmmTransformRegistry tests
 *
 * Verifies the full TS adapter interface without requiring the native build:
 *   • createTransform lifecycle
 *   • convertStrip shape + determinism
 *   • known-target checksums (quantized u16 → sha256 for cross-run stability)
 *   • CmmTransformRegistry dedup / sha256 binding
 *   • Error cases: bad session, wrong channel count, buffer too small
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { MockCmmAdapter }         from '../../src/efos/cmm/mock_cmm_adapter.js';
import { CmmTransformRegistry, computeTransformSha256 }
                                  from '../../src/efos/cmm/cmm_transform_registry.js';
import { CmmError }               from '../../src/efos/cmm/cmm_adapter.js';
import type { CmmTransformSpec }  from '../../src/efos/cmm/cmm_adapter.js';
import { EPSON_P9570_CHANNELSET } from '../../src/efos/rip/fixtures/epson_p9570_channelset.js';

// ── Test helpers ──────────────────────────────────────────────────────────────

/** Quantize float [0..1] → u16 (deterministic; reduces float noise in checksums) */
function quantizeToU16(planes: Float32Array[]): Uint16Array[] {
  return planes.map(p => {
    const out = new Uint16Array(p.length);
    for (let i = 0; i < p.length; i++) {
      out[i] = Math.round(Math.min(1, Math.max(0, p[i]!)) * 65535);
    }
    return out;
  });
}

function sha256OfU16(arr: Uint16Array): string {
  return createHash('sha256').update(Buffer.from(arr.buffer)).digest('hex');
}

/** Synthetic solid-colour RGB strip (w×h pixels, all same colour) */
function solidRGB(w: number, h: number, r: number, g: number, b: number): Float32Array {
  const buf = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    buf[i * 3 + 0] = r;
    buf[i * 3 + 1] = g;
    buf[i * 3 + 2] = b;
  }
  return buf;
}

function makeSpec(override?: Partial<CmmTransformSpec>): CmmTransformSpec {
  return {
    srcProfileSha256:      'src-sha-fake-aaaa',
    srcProfileBytes:       new Uint8Array([0x00, 0x01]),
    dstProfileSha256:      'dst-sha-fake-bbbb',
    dstProfileBytes:       new Uint8Array([0x00, 0x02]),
    intent:                'relative_colorimetric',
    blackPointCompensation: true,
    adaptation:            'bradford',
    channelset:            EPSON_P9570_CHANNELSET,
    channelset_sha256:     'cs-sha-fake-cccc',
    ...override,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('MockCmmAdapter', () => {

  it('1 — createTransform returns correct shape', () => {
    const adapter = new MockCmmAdapter();
    const spec    = makeSpec();
    const session = adapter.createTransform(spec);

    assert.ok(session.session_id.length > 0, 'session_id should be set');
    assert.equal(session.out_channels, EPSON_P9570_CHANNELSET.ordered_channels.length);
    assert.deepEqual(session.channel_keys, EPSON_P9570_CHANNELSET.ordered_channels);
  });

  it('2 — convertStrip output planes have correct length', () => {
    const adapter = new MockCmmAdapter();
    const spec    = makeSpec();
    const session = adapter.createTransform(spec);
    const N       = session.out_channels;  // 12 for P9570
    const w = 32, h = 4;

    const planes = Array.from({ length: N }, () => new Float32Array(w * h));
    adapter.convertStrip({ session, w, hPx: h, rgbF32: solidRGB(w, h, 0.5, 0.3, 0.1), outPlanesF32: planes });

    for (const p of planes) {
      assert.equal(p.length, w * h);
    }
  });

  it('3 — C channel = 1 - R for pure colours', () => {
    const adapter = new MockCmmAdapter();
    const spec    = makeSpec();
    const session = adapter.createTransform(spec);
    const N       = session.out_channels;
    const w = 4, h = 1;

    // Pure red pixel: R=1 G=0 B=0  → C=0, M=1, Y=1
    const rgb    = solidRGB(w, h, 1.0, 0.0, 0.0);
    const planes = Array.from({ length: N }, () => new Float32Array(w * h));
    adapter.convertStrip({ session, w, hPx: h, rgbF32: rgb, outPlanesF32: planes });

    const keys   = session.channel_keys;
    const cIdx   = keys.indexOf('C');
    const mIdx   = keys.indexOf('M');
    const yIdx   = keys.indexOf('Y');

    assert.ok(cIdx >= 0, 'C channel should exist');
    assert.ok(mIdx >= 0, 'M channel should exist');
    assert.ok(yIdx >= 0, 'Y channel should exist');

    // For pure red (R=1): C = 1-1 = 0
    for (let i = 0; i < w * h; i++) {
      assert.ok(Math.abs(planes[cIdx]![i]! - 0.0) < 1e-5, `C[${i}] should be 0`);
      assert.ok(Math.abs(planes[mIdx]![i]! - 1.0) < 1e-5, `M[${i}] should be 1`);
      assert.ok(Math.abs(planes[yIdx]![i]! - 1.0) < 1e-5, `Y[${i}] should be 1`);
    }
  });

  it('4 — determinism: same input → identical output (multiple runs)', () => {
    const adapter = new MockCmmAdapter();
    const spec    = makeSpec();
    const N       = EPSON_P9570_CHANNELSET.ordered_channels.length;
    const w = 16, h = 8;
    const rgb     = solidRGB(w, h, 0.4, 0.6, 0.2);

    const results: string[][] = [];
    for (let run = 0; run < 3; run++) {
      const session = adapter.createTransform(spec);
      const planes  = Array.from({ length: N }, () => new Float32Array(w * h));
      adapter.convertStrip({ session, w, hPx: h, rgbF32: rgb, outPlanesF32: planes });
      results.push(quantizeToU16(planes).map(sha256OfU16));
      adapter.freeTransform(session);
    }

    for (let i = 0; i < results.length - 1; i++) {
      assert.deepEqual(results[i], results[i + 1], `Run ${i} and ${i + 1} should match`);
    }
  });

  it('5 — known target: pure neutral grey (R=G=B=0.5)', () => {
    // P9570 channels: C, LC, M, LM, Y, GY, LGY, O, G, V, PK, MK (no bare K)
    // For R=G=B=0.5: K_internal = min(0.5,0.5,0.5) = 0.5
    //   C=M=Y=0.5, PK=MK=0.5, LC=LM=0.25, GY=0.4, LGY=0.25, O=G=V=0
    const adapter = new MockCmmAdapter();
    const session = adapter.createTransform(makeSpec());
    const N       = session.out_channels;
    const w = 2, h = 2;

    const planes = Array.from({ length: N }, () => new Float32Array(w * h));
    adapter.convertStrip({ session, w, hPx: h, rgbF32: solidRGB(w, h, 0.5, 0.5, 0.5), outPlanesF32: planes });

    const keys = session.channel_keys;
    const get  = (k: string) => {
      const idx = keys.indexOf(k);
      assert.ok(idx >= 0, `Channel '${k}' not found in keys: [${keys.join(', ')}]`);
      return planes[idx]![0]!;
    };

    // Allow small float tolerance
    const eps = 1e-5;
    assert.ok(Math.abs(get('C')   - 0.5)  < eps, 'C should be 0.5');
    assert.ok(Math.abs(get('M')   - 0.5)  < eps, 'M should be 0.5');
    assert.ok(Math.abs(get('Y')   - 0.5)  < eps, 'Y should be 0.5');
    assert.ok(Math.abs(get('PK')  - 0.5)  < eps, 'PK should be 0.5');
    assert.ok(Math.abs(get('MK')  - 0.5)  < eps, 'MK should be 0.5');
    assert.ok(Math.abs(get('LC')  - 0.25) < eps, 'LC should be 0.25');
    assert.ok(Math.abs(get('LM')  - 0.25) < eps, 'LM should be 0.25');
    assert.ok(Math.abs(get('GY')  - 0.4)  < eps, 'GY should be 0.4');
    assert.ok(Math.abs(get('LGY') - 0.25) < eps, 'LGY should be 0.25');
    assert.ok(Math.abs(get('O')   - 0.0)  < eps, 'O should be 0');
    assert.ok(Math.abs(get('G')   - 0.0)  < eps, 'G should be 0');
    assert.ok(Math.abs(get('V')   - 0.0)  < eps, 'V should be 0');
  });

  it('6 — freeTransform releases session; further convertStrip throws', () => {
    const adapter = new MockCmmAdapter();
    const spec    = makeSpec();
    const session = adapter.createTransform(spec);
    adapter.freeTransform(session);

    const planes = Array.from({ length: session.out_channels }, () => new Float32Array(4));
    assert.throws(
      () => adapter.convertStrip({ session, w: 2, hPx: 2, rgbF32: new Float32Array(12), outPlanesF32: planes }),
      (e: any) => e instanceof CmmError && e.code === 'cmm.handle_invalid',
    );
  });

  it('7 — error: outPlanesF32 wrong count throws channel_count_mismatch', () => {
    const adapter = new MockCmmAdapter();
    const session = adapter.createTransform(makeSpec());
    const planes  = Array.from({ length: 3 }, () => new Float32Array(4));  // wrong: should be 12

    assert.throws(
      () => adapter.convertStrip({ session, w: 2, hPx: 2, rgbF32: new Float32Array(12), outPlanesF32: planes }),
      (e: any) => e instanceof CmmError && e.code === 'cmm.channel_count_mismatch',
    );
  });

  it('8 — error: rgbF32 too short throws buffer_size_mismatch', () => {
    const adapter = new MockCmmAdapter();
    const session = adapter.createTransform(makeSpec());
    const N       = session.out_channels;
    const planes  = Array.from({ length: N }, () => new Float32Array(8));

    assert.throws(
      () => adapter.convertStrip({ session, w: 2, hPx: 4, rgbF32: new Float32Array(3), outPlanesF32: planes }),
      (e: any) => e instanceof CmmError && e.code === 'cmm.buffer_size_mismatch',
    );
  });

  it('9 — activeSessionCount tracks live sessions', () => {
    const adapter = new MockCmmAdapter();
    assert.equal(adapter.activeSessionCount, 0);
    const s1 = adapter.createTransform(makeSpec());
    const s2 = adapter.createTransform(makeSpec());
    assert.equal(adapter.activeSessionCount, 2);
    adapter.freeTransform(s1);
    assert.equal(adapter.activeSessionCount, 1);
    adapter.freeTransform(s2);
    assert.equal(adapter.activeSessionCount, 0);
  });

});

describe('CmmTransformRegistry', () => {

  it('10 — computeTransformSha256 is stable + unique for different specs', () => {
    const specA = makeSpec();
    const specB = makeSpec({ srcProfileSha256: 'different-sha' });

    const shaA1 = computeTransformSha256(specA);
    const shaA2 = computeTransformSha256(specA);
    const shaB  = computeTransformSha256(specB);

    assert.equal(shaA1, shaA2, 'Same spec should produce same sha256');
    assert.notEqual(shaA1, shaB, 'Different specs should produce different sha256');
    assert.ok(shaA1.length === 64, 'Should be a 64-char hex sha256');
  });

  it('11 — getOrCreate caches by transform_sha256 (same spec → same session)', () => {
    const adapter  = new MockCmmAdapter();
    const registry = new CmmTransformRegistry(adapter);
    const spec     = makeSpec();

    const s1 = registry.getOrCreate(spec);
    const s2 = registry.getOrCreate(spec);

    assert.strictEqual(s1, s2, 'Same spec should return the same cached session');
    assert.equal(adapter.activeSessionCount, 1, 'Only one native session should be created');
    assert.equal(registry.activeCount, 1);

    registry.freeAll();
  });

  it('12 — different specs create separate sessions', () => {
    const adapter  = new MockCmmAdapter();
    const registry = new CmmTransformRegistry(adapter);

    const s1 = registry.getOrCreate(makeSpec({ dstProfileSha256: 'sha-aaa' }));
    const s2 = registry.getOrCreate(makeSpec({ dstProfileSha256: 'sha-bbb' }));

    assert.notStrictEqual(s1, s2);
    assert.notEqual(s1.transform_sha256, s2.transform_sha256);
    assert.equal(registry.activeCount, 2);

    registry.freeAll();
    assert.equal(registry.activeCount, 0);
  });

  it('13 — transform_sha256 is set correctly by registry', () => {
    const adapter  = new MockCmmAdapter();
    const registry = new CmmTransformRegistry(adapter);
    const spec     = makeSpec();

    const session  = registry.getOrCreate(spec);
    const expected = computeTransformSha256(spec);

    assert.equal(session.transform_sha256, expected);
    registry.freeAll();
  });

  it('14 — freeByTransformSha removes session from cache', () => {
    const adapter  = new MockCmmAdapter();
    const registry = new CmmTransformRegistry(adapter);
    const spec     = makeSpec();

    const session = registry.getOrCreate(spec);
    assert.equal(registry.activeCount, 1);

    registry.freeByTransformSha(session.transform_sha256);
    assert.equal(registry.activeCount, 0);

    // Calling getOrCreate again creates a NEW session (old one was freed)
    const session2 = registry.getOrCreate(spec);
    assert.notStrictEqual(session, session2, 'Should be a new session after free');
    registry.freeAll();
  });

  it('15 — convertStrip via registry works end-to-end', () => {
    const adapter  = new MockCmmAdapter();
    const registry = new CmmTransformRegistry(adapter);
    const spec     = makeSpec();
    const session  = registry.getOrCreate(spec);
    const N        = session.out_channels;
    const w = 8, h = 4;

    const planes = Array.from({ length: N }, () => new Float32Array(w * h));
    registry.convertStrip({
      session,
      w, hPx: h,
      rgbF32: solidRGB(w, h, 1.0, 0.0, 0.0),
      outPlanesF32: planes,
    });

    // Sanity: C channel should be 0 for pure red
    const cIdx = session.channel_keys.indexOf('C');
    assert.ok(cIdx >= 0);
    for (let i = 0; i < w * h; i++) {
      assert.ok(Math.abs(planes[cIdx]![i]! - 0.0) < 1e-5);
    }

    registry.freeAll();
  });

});
