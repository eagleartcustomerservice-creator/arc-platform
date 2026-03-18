/**
 * efosRenderSnapshot — test suite
 *
 * Covers:
 *   - buildRenderSnapshotV2: correct field extraction from job row
 *   - renderSnapshotHash: deterministic hash
 *   - sealOrAssertRenderSnapshotImmutable: first-seal, second-verify, mismatch
 *   - RenderImmutabilityError: error class properties
 *   - deterministicSeedFromJob: stable seed from identity fields
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRenderSnapshotV2,
  renderSnapshotHash,
  sealOrAssertRenderSnapshotImmutable,
  RenderImmutabilityError,
  deterministicSeedFromJob,
} from '../../src/services/efosRenderSnapshot.js';
import type { EfosRipJob } from '../../src/types/efosRip.js';

function makeJob(overrides: Partial<EfosRipJob> = {}): EfosRipJob {
  return {
    job_id: 'test-job-001',
    input_sha256: 'aaa111',
    job_spec_hash: 'bbb222',
    dpi_x: 360,
    dpi_y: 360,
    width_px: 1024,
    height_px: 2048,
    tile_size: 512,
    screening_version: 'error_diffusion_v1',
    engine_build_id: 'engine-001',
    policy_hash: 'policy-abc',
    preset_hash: null,
    bundle_hash: null,
    raster_sha256: null,
    job_hash: null,
    status: 'claimed',
    error_code: null,
    error_message: null,
    transport_profile_id: 'tp-001',
    source_file_path: '/tmp/test.rgb8',
    output_dir: null,
    created_by: 'test-user',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    finished_at: null,
    raster_manifest_json: null,
    pdf_path: null,
    transport_job_id: null,
    retry_count: 0,
    cache_dir: null,
    render_snapshot_json: null,
    render_snapshot_hash: null,
    render_sealed_at: null,
    ...overrides,
  };
}

describe('efosRenderSnapshot', () => {
  describe('buildRenderSnapshotV2', () => {
    it('extracts all fields from a job row', () => {
      const job = makeJob();
      const snapshot = buildRenderSnapshotV2(job);

      assert.equal(snapshot.version, '2');
      assert.equal(snapshot.input_sha256, 'aaa111');
      assert.equal(snapshot.job_spec_hash, 'bbb222');
      assert.equal(snapshot.engine_build_id, 'engine-001');
      assert.equal(snapshot.screening_version, 'error_diffusion_v1');
      assert.equal(snapshot.policy_hash, 'policy-abc');
      assert.equal(snapshot.preset_hash, null);
      assert.equal(snapshot.bundle_hash, null);
      assert.equal(snapshot.dpi_x, 360);
      assert.equal(snapshot.dpi_y, 360);
      assert.equal(snapshot.width_px, 1024);
      assert.equal(snapshot.height_px, 2048);
      assert.equal(snapshot.tile_size, 512);
      assert.equal(snapshot.color_mode, 'identity');
    });

    it('uses specified colorMode', () => {
      const job = makeJob();
      const snapshot = buildRenderSnapshotV2(job, 'matrix_v1');
      assert.equal(snapshot.color_mode, 'matrix_v1');
    });

    it('normalizes null policy_hash to empty string', () => {
      const job = makeJob({ policy_hash: null });
      const snapshot = buildRenderSnapshotV2(job);
      assert.equal(snapshot.policy_hash, '');
    });
  });

  describe('renderSnapshotHash', () => {
    it('returns 64-char hex', () => {
      const snapshot = buildRenderSnapshotV2(makeJob());
      const hash = renderSnapshotHash(snapshot);
      assert.equal(hash.length, 64);
      assert.match(hash, /^[0-9a-f]{64}$/);
    });

    it('is deterministic — same snapshot → same hash', () => {
      const snapshot = buildRenderSnapshotV2(makeJob());
      assert.equal(renderSnapshotHash(snapshot), renderSnapshotHash(snapshot));
    });

    it('different snapshot → different hash', () => {
      const h1 = renderSnapshotHash(buildRenderSnapshotV2(makeJob({ dpi_x: 300 })));
      const h2 = renderSnapshotHash(buildRenderSnapshotV2(makeJob({ dpi_x: 600 })));
      assert.notEqual(h1, h2);
    });

    it('key order does not matter (canonical JSON)', () => {
      const job1 = makeJob();
      const job2 = makeJob(); // same fields
      assert.equal(
        renderSnapshotHash(buildRenderSnapshotV2(job1)),
        renderSnapshotHash(buildRenderSnapshotV2(job2)),
      );
    });
  });

  describe('sealOrAssertRenderSnapshotImmutable', () => {
    it('first call returns sealed=true', () => {
      const job = makeJob();
      const result = sealOrAssertRenderSnapshotImmutable(job);
      assert.equal(result.sealed, true);
      assert.ok(result.hash);
      assert.equal(result.snapshot.version, '2');
    });

    it('second call with matching hash returns sealed=false', () => {
      const job = makeJob();
      const { hash } = sealOrAssertRenderSnapshotImmutable(job);

      // Simulate DB persistence: set the sealed hash on the job
      const sealedJob = makeJob({ render_snapshot_hash: hash });
      const result = sealOrAssertRenderSnapshotImmutable(sealedJob);
      assert.equal(result.sealed, false);
      assert.equal(result.hash, hash);
    });

    it('throws RenderImmutabilityError on hash mismatch', () => {
      const job = makeJob({ render_snapshot_hash: 'wrong-hash-value-000000000000000000000000000000' });
      assert.throws(
        () => sealOrAssertRenderSnapshotImmutable(job),
        (err: unknown) => {
          const e = err as RenderImmutabilityError;
          return e instanceof RenderImmutabilityError
            && e.code === 'RENDER_IMMUTABILITY_VIOLATION'
            && e.field === 'render_snapshot_hash'
            && e.expected === 'wrong-hash-value-000000000000000000000000000000'
            && e.actual.length === 64;
        },
      );
    });

    it('uses colorMode parameter for snapshot computation', () => {
      const job = makeJob();
      const r1 = sealOrAssertRenderSnapshotImmutable(job, 'identity');
      const r2 = sealOrAssertRenderSnapshotImmutable(job, 'matrix_v1');
      assert.notEqual(r1.hash, r2.hash);
    });
  });

  describe('RenderImmutabilityError', () => {
    it('has correct code property', () => {
      const err = new RenderImmutabilityError('field', 'expected', 'actual');
      assert.equal(err.code, 'RENDER_IMMUTABILITY_VIOLATION');
    });

    it('has field, expected, actual properties', () => {
      const err = new RenderImmutabilityError('dpi_x', '300', '600');
      assert.equal(err.field, 'dpi_x');
      assert.equal(err.expected, '300');
      assert.equal(err.actual, '600');
    });

    it('extends Error', () => {
      const err = new RenderImmutabilityError('f', 'e', 'a');
      assert.ok(err instanceof Error);
      assert.equal(err.name, 'RenderImmutabilityError');
    });

    it('has descriptive message', () => {
      const err = new RenderImmutabilityError('render_snapshot_hash', 'abc', 'xyz');
      assert.ok(err.message.includes('render_snapshot_hash'));
      assert.ok(err.message.includes('abc'));
      assert.ok(err.message.includes('xyz'));
    });
  });

  describe('deterministicSeedFromJob', () => {
    it('returns 64-char hex', () => {
      const seed = deterministicSeedFromJob(makeJob());
      assert.equal(seed.length, 64);
      assert.match(seed, /^[0-9a-f]{64}$/);
    });

    it('same job → same seed', () => {
      const job = makeJob();
      assert.equal(deterministicSeedFromJob(job), deterministicSeedFromJob(job));
    });

    it('different input_sha256 → different seed', () => {
      const s1 = deterministicSeedFromJob(makeJob({ input_sha256: 'aaa' }));
      const s2 = deterministicSeedFromJob(makeJob({ input_sha256: 'bbb' }));
      assert.notEqual(s1, s2);
    });

    it('different engine_build_id → different seed', () => {
      const s1 = deterministicSeedFromJob(makeJob({ engine_build_id: 'engine-1' }));
      const s2 = deterministicSeedFromJob(makeJob({ engine_build_id: 'engine-2' }));
      assert.notEqual(s1, s2);
    });
  });
});
