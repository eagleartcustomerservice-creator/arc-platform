/**
 * Build Identity Immutability Gate — test suite
 *
 * Covers enforceBuildIdentity():
 *   First lock:
 *     - Persists build identity on jobs
 *     - Persists build identity on manifests
 *     - Writes governance.engine_build_locked event
 *     - Returns ok: true with locked identity
 *
 *   Same build on retry:
 *     - Returns ok: true (no-op)
 *
 *   Build mismatch:
 *     - Returns ok: false with governance.engine_build_breach
 *     - Sets job status = failed
 *     - Writes governance.engine_build_breach event with mismatch details
 *
 *   Job not found:
 *     - Returns ok: false with governance.job_not_found
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../../src/db/migrate.js';
import { enforceBuildIdentity } from '../../src/services/efosBuildIdentityGate.js';

// ── Helpers ─────────────────────────────────────────────────────────

let db: any;

const NOW = new Date().toISOString();
const JOB_ID = 'job-bgate-001';
const MANIFEST_ID = 'm_bgate_test_01';

const BUILD_INFO = {
  engine_build_id: 'engine-v1',
  engine_git_sha: 'abc123def456',
  engine_build_time: '2026-02-20T10:00:00.000Z',
  rip_version: 'rip.v2',
  color_pipeline_version: 'color.v1',
  transport_pipeline_version: 'transport.v1',
};

function seedTransportProfile(): void {
  db.prepare(`
    INSERT OR IGNORE INTO efos_transport_profiles (
      transport_profile_id, printer_model, driver, connection,
      media_key, dpi_x, dpi_y, profile_hash,
      status, created_at, updated_at
    ) VALUES (
      'tp-001', 'Epson P5370', 'ipp', 'cups',
      'hahnemuhle_photo_rag_308', 360, 360, 'ph-test-hash',
      'active', ?, ?
    )
  `).run(NOW, NOW);
}

function seedJob(): void {
  seedTransportProfile();
  db.prepare(`
    INSERT INTO efos_print_jobs (
      job_id, input_sha256, job_spec_hash,
      dpi_x, dpi_y, width_px, height_px, tile_size,
      engine_build_id, transport_profile_id,
      status, created_at, updated_at
    ) VALUES (
      ?, 'abc123', 'spec-hash-001',
      360, 360, 7200, 4800, 512,
      'engine-v1', 'tp-001',
      'claimed', ?, ?
    )
  `).run(JOB_ID, NOW, NOW);
}

function seedManifest(): void {
  db.prepare(`
    INSERT INTO efos_print_manifests (
      manifest_id, job_id, manifest_version, render_snapshot_hash,
      input_sha256, raster_width_px, raster_height_px,
      tile_w, tile_h, tiles_x, tiles_y, tile_count,
      tile_order, leaf_hash_alg, merkle_hash_alg,
      transport_profile_id, cups_queue,
      created_at, updated_at
    ) VALUES (
      ?, ?, 'efos.print_manifest.v1', 'rsh-test',
      'abc123', 7200, 4800,
      512, 512, 15, 10, 150,
      'row_major_ty_tx', 'sha256', 'sha256',
      'tp-001', 'EpsonP5370',
      ?, ?
    )
  `).run(MANIFEST_ID, JOB_ID, NOW, NOW);
}

function defaultArgs() {
  return {
    job_id: JOB_ID,
    manifest_id: MANIFEST_ID,
    build_info: { ...BUILD_INFO },
  };
}

// ── Setup ──────────────────────────────────────────────────────────

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => db.close());

beforeEach(() => {
  db.prepare('DELETE FROM efos_strip_events').run();
  db.prepare('DELETE FROM efos_print_manifest_tiles').run();
  db.prepare('DELETE FROM efos_print_manifests').run();
  db.prepare('DELETE FROM efos_print_jobs').run();
  db.prepare('DELETE FROM efos_transport_profiles').run();
});

// ── First Lock Tests ─────────────────────────────────────────────

describe('enforceBuildIdentity — first lock', () => {
  it('returns ok: true with locked build identity', () => {
    seedJob();
    seedManifest();

    const result = enforceBuildIdentity(db, defaultArgs());

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.deepEqual(result.locked, BUILD_INFO);
    }
  });

  it('persists build identity on jobs', () => {
    seedJob();
    seedManifest();

    enforceBuildIdentity(db, defaultArgs());

    const job = db.prepare(
      'SELECT engine_git_sha, engine_build_time, rip_version, color_pipeline_version, transport_pipeline_version FROM efos_print_jobs WHERE job_id = ?',
    ).get(JOB_ID);
    assert.equal(job.engine_git_sha, BUILD_INFO.engine_git_sha);
    assert.equal(job.engine_build_time, BUILD_INFO.engine_build_time);
    assert.equal(job.rip_version, BUILD_INFO.rip_version);
    assert.equal(job.color_pipeline_version, BUILD_INFO.color_pipeline_version);
    assert.equal(job.transport_pipeline_version, BUILD_INFO.transport_pipeline_version);
  });

  it('persists build identity on manifests', () => {
    seedJob();
    seedManifest();

    enforceBuildIdentity(db, defaultArgs());

    const manifest = db.prepare(
      'SELECT engine_build_id, engine_git_sha, engine_build_time, rip_version, color_pipeline_version, transport_pipeline_version FROM efos_print_manifests WHERE manifest_id = ?',
    ).get(MANIFEST_ID);
    assert.equal(manifest.engine_build_id, BUILD_INFO.engine_build_id);
    assert.equal(manifest.engine_git_sha, BUILD_INFO.engine_git_sha);
    assert.equal(manifest.engine_build_time, BUILD_INFO.engine_build_time);
    assert.equal(manifest.rip_version, BUILD_INFO.rip_version);
    assert.equal(manifest.color_pipeline_version, BUILD_INFO.color_pipeline_version);
    assert.equal(manifest.transport_pipeline_version, BUILD_INFO.transport_pipeline_version);
  });

  it('writes governance.engine_build_locked event', () => {
    seedJob();
    seedManifest();

    enforceBuildIdentity(db, defaultArgs());

    const events = db.prepare(
      "SELECT * FROM efos_strip_events WHERE job_id = ? AND event_type = 'governance.engine_build_locked'",
    ).all(JOB_ID);
    assert.equal(events.length, 1);
    const details = JSON.parse(events[0].details_json);
    assert.equal(details.action, 'first_lock');
    assert.deepEqual(details.build_info, BUILD_INFO);
  });
});

// ── Same Build Retry ──────────────────────────────────────────────

describe('enforceBuildIdentity — same build retry', () => {
  it('returns ok: true on retry with same build', () => {
    seedJob();
    seedManifest();

    const first = enforceBuildIdentity(db, defaultArgs());
    assert.equal(first.ok, true);

    const second = enforceBuildIdentity(db, defaultArgs());
    assert.equal(second.ok, true);
  });

  it('does not write a second lock event', () => {
    seedJob();
    seedManifest();

    enforceBuildIdentity(db, defaultArgs());
    enforceBuildIdentity(db, defaultArgs());

    const events = db.prepare(
      "SELECT COUNT(*) as cnt FROM efos_strip_events WHERE job_id = ? AND event_type = 'governance.engine_build_locked'",
    ).get(JOB_ID);
    assert.equal(events.cnt, 1);
  });
});

// ── Build Mismatch ────────────────────────────────────────────────

describe('enforceBuildIdentity — build mismatch', () => {
  it('returns ok: false with governance.engine_build_breach on git_sha mismatch', () => {
    seedJob();
    seedManifest();

    enforceBuildIdentity(db, defaultArgs());

    const result = enforceBuildIdentity(db, {
      ...defaultArgs(),
      build_info: { ...BUILD_INFO, engine_git_sha: 'different_sha_999' },
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.error_code, 'governance.engine_build_breach');
    }
  });

  it('sets job status = failed', () => {
    seedJob();
    seedManifest();

    enforceBuildIdentity(db, defaultArgs());
    enforceBuildIdentity(db, {
      ...defaultArgs(),
      build_info: { ...BUILD_INFO, rip_version: 'rip.v3' },
    });

    const job = db.prepare('SELECT status, error_code FROM efos_print_jobs WHERE job_id = ?').get(JOB_ID);
    assert.equal(job.status, 'failed');
    assert.equal(job.error_code, 'governance.engine_build_breach');
  });

  it('writes governance.engine_build_breach event with mismatch details', () => {
    seedJob();
    seedManifest();

    enforceBuildIdentity(db, defaultArgs());
    enforceBuildIdentity(db, {
      ...defaultArgs(),
      build_info: { ...BUILD_INFO, color_pipeline_version: 'color.v2' },
    });

    const events = db.prepare(
      "SELECT * FROM efos_strip_events WHERE job_id = ? AND event_type = 'governance.engine_build_breach'",
    ).all(JOB_ID);
    assert.equal(events.length, 1);
    const details = JSON.parse(events[0].details_json);
    assert.ok(Array.isArray(details.mismatches));
    assert.ok(details.mismatches.length > 0);
    assert.ok(details.expected);
    assert.ok(details.actual);
  });

  it('detects multiple field mismatches', () => {
    seedJob();
    seedManifest();

    enforceBuildIdentity(db, defaultArgs());

    const result = enforceBuildIdentity(db, {
      ...defaultArgs(),
      build_info: {
        ...BUILD_INFO,
        engine_git_sha: 'new-sha',
        rip_version: 'rip.v99',
        transport_pipeline_version: 'transport.v99',
      },
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.error_message, /engine_git_sha/);
    }
  });
});

// ── Edge Cases ────────────────────────────────────────────────────

describe('enforceBuildIdentity — edge cases', () => {
  it('returns ok: false when job does not exist', () => {
    const result = enforceBuildIdentity(db, {
      ...defaultArgs(),
      job_id: 'nonexistent-job-id',
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.error_code, 'governance.job_not_found');
    }
  });
});
