/**
 * Transport Immutability Gate — test suite
 *
 * Covers enforceTransportImmutability():
 *   First lock:
 *     - Persists plan hash + options hash + lp_args_json on jobs
 *     - Persists plan hash + options hash + lp_args_json on manifest
 *     - Writes governance.transport_locked event to efos_strip_events
 *     - Returns ok: true with computed hashes
 *
 *   Same input on retry:
 *     - Returns ok: true, no change to DB
 *
 *   Plan hash mismatch:
 *     - Returns ok: false with governance.transport_plan_breach
 *     - Sets job status = failed with error_code
 *     - Writes governance.transport_plan_breach event
 *
 *   Options hash mismatch:
 *     - Returns ok: false with governance.transport_options_breach
 *     - Sets job status = failed with error_code
 *     - Writes governance.transport_options_breach event with old/new lp_args_json
 *
 *   Job not found:
 *     - Returns ok: false with governance.job_not_found
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { migrate } from '../../../../src/db/migrate.js';
import { enforceTransportImmutability } from '../../src/services/efosTransportGate.js';

// ── Helpers ─────────────────────────────────────────────────────────

let db: any;

function sha256Hex(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

function stableStringify(obj: unknown): string {
  return JSON.stringify(sortDeep(obj));
}

function sortDeep(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sortDeep);
  const sorted: Record<string, unknown> = {};
  const keys = Object.keys(value as Record<string, unknown>).sort();
  for (const key of keys) {
    sorted[key] = sortDeep((value as Record<string, unknown>)[key]);
  }
  return sorted;
}

const NOW = new Date().toISOString();
const JOB_ID = 'job-tgate-001';
const MANIFEST_ID = 'm_tgate_test_01';

const TRANSPORT_PLAN = {
  printer_model: 'Epson P5370',
  media_key: 'hahnemuhle_photo_rag_308',
  dpi_x: 360,
  dpi_y: 360,
};

const LP_ARGS = ['-o', 'media=Custom.18x24in', '-o', 'print-quality=5'];
const CUPS_QUEUE = 'EpsonP5370';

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
    transport_plan: TRANSPORT_PLAN,
    cups_queue: CUPS_QUEUE,
    lp_args: LP_ARGS,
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

describe('enforceTransportImmutability — first lock', () => {
  it('returns ok: true with computed hashes', () => {
    seedJob();
    seedManifest();

    const result = enforceTransportImmutability(db, defaultArgs());

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.transport_plan_hash.length, 64);
      assert.equal(result.transport_options_hash.length, 64);
      assert.ok(result.transport_plan_json);
      assert.ok(result.lp_args_json);
    }
  });

  it('persists plan hash + options hash + lp_args_json on jobs', () => {
    seedJob();
    seedManifest();

    const result = enforceTransportImmutability(db, defaultArgs());
    assert.equal(result.ok, true);
    if (!result.ok) return;

    const job = db.prepare(
      'SELECT transport_plan_hash, transport_options_hash, lp_args_json, transport_plan_json FROM efos_print_jobs WHERE job_id = ?',
    ).get(JOB_ID);
    assert.equal(job.transport_plan_hash, result.transport_plan_hash);
    assert.equal(job.transport_options_hash, result.transport_options_hash);
    assert.equal(job.lp_args_json, result.lp_args_json);
    assert.equal(job.transport_plan_json, result.transport_plan_json);
  });

  it('persists plan hash + options hash + lp_args_json on manifest', () => {
    seedJob();
    seedManifest();

    const result = enforceTransportImmutability(db, defaultArgs());
    assert.equal(result.ok, true);
    if (!result.ok) return;

    const manifest = db.prepare(
      'SELECT transport_plan_hash, transport_options_hash, lp_args_json, transport_plan_json FROM efos_print_manifests WHERE manifest_id = ?',
    ).get(MANIFEST_ID);
    assert.equal(manifest.transport_plan_hash, result.transport_plan_hash);
    assert.equal(manifest.transport_options_hash, result.transport_options_hash);
    assert.equal(manifest.lp_args_json, result.lp_args_json);
    assert.equal(manifest.transport_plan_json, result.transport_plan_json);
  });

  it('writes governance.transport_locked event to efos_strip_events', () => {
    seedJob();
    seedManifest();

    enforceTransportImmutability(db, defaultArgs());

    const events = db.prepare(
      "SELECT * FROM efos_strip_events WHERE job_id = ? AND event_type = 'governance.transport_locked'",
    ).all(JOB_ID);
    assert.equal(events.length, 1);
    const details = JSON.parse(events[0].details_json);
    assert.equal(details.action, 'first_lock');
    assert.ok(details.transport_plan_hash);
    assert.ok(details.transport_options_hash);
  });
});

// ── Same Input Retry ──────────────────────────────────────────────

describe('enforceTransportImmutability — same input retry', () => {
  it('returns ok: true on retry with same input', () => {
    seedJob();
    seedManifest();

    const first = enforceTransportImmutability(db, defaultArgs());
    assert.equal(first.ok, true);

    const second = enforceTransportImmutability(db, defaultArgs());
    assert.equal(second.ok, true);
    if (first.ok && second.ok) {
      assert.equal(first.transport_plan_hash, second.transport_plan_hash);
      assert.equal(first.transport_options_hash, second.transport_options_hash);
    }
  });

  it('does not write a second lock event', () => {
    seedJob();
    seedManifest();

    enforceTransportImmutability(db, defaultArgs());
    enforceTransportImmutability(db, defaultArgs());

    const events = db.prepare(
      "SELECT COUNT(*) as cnt FROM efos_strip_events WHERE job_id = ? AND event_type = 'governance.transport_locked'",
    ).get(JOB_ID);
    assert.equal(events.cnt, 1);
  });
});

// ── Plan Hash Mismatch ────────────────────────────────────────────

describe('enforceTransportImmutability — plan hash mismatch', () => {
  it('returns ok: false with governance.transport_plan_breach', () => {
    seedJob();
    seedManifest();

    // First lock
    enforceTransportImmutability(db, defaultArgs());

    // Different plan
    const result = enforceTransportImmutability(db, {
      ...defaultArgs(),
      transport_plan: { ...TRANSPORT_PLAN, dpi_x: 600 },
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.error_code, 'governance.transport_plan_breach');
    }
  });

  it('sets job status = failed with correct error_code', () => {
    seedJob();
    seedManifest();

    enforceTransportImmutability(db, defaultArgs());
    enforceTransportImmutability(db, {
      ...defaultArgs(),
      transport_plan: { ...TRANSPORT_PLAN, media_key: 'different_media' },
    });

    const job = db.prepare('SELECT status, error_code FROM efos_print_jobs WHERE job_id = ?').get(JOB_ID);
    assert.equal(job.status, 'failed');
    assert.equal(job.error_code, 'governance.transport_plan_breach');
  });

  it('writes governance.transport_plan_breach event', () => {
    seedJob();
    seedManifest();

    enforceTransportImmutability(db, defaultArgs());
    enforceTransportImmutability(db, {
      ...defaultArgs(),
      transport_plan: { ...TRANSPORT_PLAN, dpi_y: 600 },
    });

    const events = db.prepare(
      "SELECT * FROM efos_strip_events WHERE job_id = ? AND event_type = 'governance.transport_plan_breach'",
    ).all(JOB_ID);
    assert.equal(events.length, 1);
    const details = JSON.parse(events[0].details_json);
    assert.equal(details.drift, 'transport_plan');
    assert.ok(details.expected);
    assert.ok(details.actual);
  });
});

// ── Options Hash Mismatch ─────────────────────────────────────────

describe('enforceTransportImmutability — options hash mismatch', () => {
  it('returns ok: false with governance.transport_options_breach', () => {
    seedJob();
    seedManifest();

    // First lock
    enforceTransportImmutability(db, defaultArgs());

    // Same plan, different lp_args
    const result = enforceTransportImmutability(db, {
      ...defaultArgs(),
      lp_args: ['-o', 'media=Custom.24x36in'],
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.error_code, 'governance.transport_options_breach');
    }
  });

  it('breach event includes old and new lp_args_json', () => {
    seedJob();
    seedManifest();

    enforceTransportImmutability(db, defaultArgs());
    enforceTransportImmutability(db, {
      ...defaultArgs(),
      cups_queue: 'DifferentQueue',
    });

    const events = db.prepare(
      "SELECT * FROM efos_strip_events WHERE job_id = ? AND event_type = 'governance.transport_options_breach'",
    ).all(JOB_ID);
    assert.equal(events.length, 1);
    const details = JSON.parse(events[0].details_json);
    assert.equal(details.drift, 'transport_options');
    assert.ok(details.old_lp_args_json !== undefined);
    assert.ok(details.new_lp_args_json !== undefined);
  });
});

// ── Job Not Found ─────────────────────────────────────────────────

describe('enforceTransportImmutability — edge cases', () => {
  it('returns ok: false when job does not exist', () => {
    const result = enforceTransportImmutability(db, {
      ...defaultArgs(),
      job_id: 'nonexistent-job-id',
    });

    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.error_code, 'governance.job_not_found');
    }
  });
});
