/**
 * Print Spec Resolver — Tests
 *
 * Covers:
 *  1.  resolve — returns valid PrintSpecV1 structure
 *  2.  resolve — spec_version is 'printspec.v1'
 *  3.  resolve — default PPI is 300
 *  4.  resolve — default color policy is engine_managed
 *  5.  resolve — default border_policy is { mode: 'none' }
 *  6.  resolve — default crop_policy is { mode: 'fit', anchor: 'center' }
 *  7.  resolve — sizeOverride is honored (w/h)
 *  8.  resolve — renderer_version matches PRINT_RENDERER_VERSION
 *  9.  resolve — output_format is 'tiff16'
 * 10.  resolve — render_intent defaults to 'relative'
 * 11.  resolve — preset_bundle_hash is 16-char hex
 * 12.  resolve — output_profile_ref is null when rip_managed
 * 13.  computeSpecHash — returns 64-char hex string
 * 14.  computeSpecHash — same inputs produce same hash (deterministic)
 * 15.  computeSpecHash — different inputs produce different hash
 * 16.  computePresetBundleHash — returns 16-char hex string
 * 17.  computePresetBundleHash — deterministic
 * 18.  migration 140 — order_print_derivatives table exists
 * 19.  migration 140 — print_qa_reports table exists
 * 20.  migration 140 — rip_jobs table exists
 * 21.  migration 140 — print quota seeded
 * 22.  migration 140 — print config keys seeded
 * 23.  migration 140 — derivative_job_queue accepts print.v1
 *
 * 23 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { PrintSpecResolver, PRINT_RENDERER_VERSION } from '../../dist-app/services/printSpecResolver.js';

/* ── Silent logger ─────────────────────────────────────────────────────────── */

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

/* ── Shared state ──────────────────────────────────────────────────────────── */

let db: any;
const orderId = randomUUID();
const assetId = randomUUID();
const masterSha256 = 'a'.repeat(64);

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => {
  db?.close();
});

/* ── Tests ─────────────────────────────────────────────────────────────────── */

describe('PrintSpecResolver', () => {
  /* ── resolve() ──────────────────────────────────────────────────────────── */

  it('1. resolve returns valid PrintSpecV1 structure', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });

    assert.ok(spec, 'spec should be defined');
    assert.equal(spec.spec_version, 'printspec.v1');
    assert.equal(spec.asset_id, assetId);
    assert.equal(spec.master_sha256, masterSha256);
    assert.ok(spec.final_size_in.w > 0);
    assert.ok(spec.final_size_in.h > 0);
    assert.ok(spec.ppi_target > 0);
    assert.equal(spec.output_format, 'tiff16');
    assert.ok(spec.renderer_version);
    assert.ok(spec.preset_bundle_hash);
  });

  it('2. spec_version is printspec.v1', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });
    assert.equal(spec.spec_version, 'printspec.v1');
  });

  it('3. default PPI is 300', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });
    assert.equal(spec.ppi_target, 300);
  });

  it('4. default color policy is engine_managed', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });
    assert.equal(spec.color_policy, 'engine_managed');
  });

  it('5. default border_policy is { mode: none }', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });
    assert.deepEqual(spec.border_policy, { mode: 'none' });
  });

  it('6. default crop_policy is { mode: fit, anchor: center }', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });
    assert.deepEqual(spec.crop_policy, { mode: 'fit', anchor: 'center' });
  });

  it('7. sizeOverride is honored (w/h)', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({
      orderId, assetId, masterSha256,
      sizeOverride: { w: 24, h: 36 },
    });
    assert.equal(spec.final_size_in.w, 24);
    assert.equal(spec.final_size_in.h, 36);
  });

  it('8. renderer_version matches PRINT_RENDERER_VERSION', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });
    assert.equal(spec.renderer_version, PRINT_RENDERER_VERSION);
  });

  it('9. output_format is tiff16', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });
    assert.equal(spec.output_format, 'tiff16');
  });

  it('10. render_intent defaults to relative', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });
    assert.equal(spec.render_intent, 'relative');
  });

  it('11. preset_bundle_hash is 16-char hex', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });
    assert.equal(spec.preset_bundle_hash.length, 16);
    assert.ok(/^[0-9a-f]{16}$/.test(spec.preset_bundle_hash));
  });

  it('12. output_profile_ref is null when rip_managed', () => {
    const resolver = new PrintSpecResolver(db, silent);
    // Set color policy to rip_managed via config
    db.prepare(
      `UPDATE derivative_global_config SET config_value = 'rip_managed' WHERE config_key = 'print_color_policy'`,
    ).run();

    try {
      const spec = resolver.resolve({ orderId, assetId, masterSha256 });
      assert.equal(spec.color_policy, 'rip_managed');
      assert.equal(spec.output_profile_ref, null);
    } finally {
      // Restore default
      db.prepare(
        `UPDATE derivative_global_config SET config_value = 'engine_managed' WHERE config_key = 'print_color_policy'`,
      ).run();
    }
  });

  /* ── computeSpecHash() ──────────────────────────────────────────────────── */

  it('13. computeSpecHash returns 64-char hex string', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });
    const hash = resolver.computeSpecHash(spec);
    assert.equal(hash.length, 64);
    assert.ok(/^[0-9a-f]{64}$/.test(hash));
  });

  it('14. computeSpecHash is deterministic (same input = same hash)', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec = resolver.resolve({ orderId, assetId, masterSha256 });
    const hash1 = resolver.computeSpecHash(spec);
    const hash2 = resolver.computeSpecHash(spec);
    assert.equal(hash1, hash2);
  });

  it('15. computeSpecHash — different inputs produce different hash', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const spec1 = resolver.resolve({
      orderId, assetId, masterSha256,
      sizeOverride: { w: 8, h: 10 },
    });
    const spec2 = resolver.resolve({
      orderId, assetId, masterSha256,
      sizeOverride: { w: 16, h: 20 },
    });
    const hash1 = resolver.computeSpecHash(spec1);
    const hash2 = resolver.computeSpecHash(spec2);
    assert.notEqual(hash1, hash2);
  });

  /* ── computePresetBundleHash() ──────────────────────────────────────────── */

  it('16. computePresetBundleHash returns 16-char hex string', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const hash = resolver.computePresetBundleHash(null, null);
    assert.equal(hash.length, 16);
    assert.ok(/^[0-9a-f]{16}$/.test(hash));
  });

  it('17. computePresetBundleHash is deterministic', () => {
    const resolver = new PrintSpecResolver(db, silent);
    const hash1 = resolver.computePresetBundleHash({ preset_id: 'p1' }, { icc_profile_id: 'srgb' });
    const hash2 = resolver.computePresetBundleHash({ preset_id: 'p1' }, { icc_profile_id: 'srgb' });
    assert.equal(hash1, hash2);
  });

  /* ── Migration 140 ──────────────────────────────────────────────────────── */

  it('18. migration 140 — order_print_derivatives table exists', () => {
    const row = db.prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='order_print_derivatives'`,
    ).get();
    assert.ok(row, 'order_print_derivatives table should exist');
  });

  it('19. migration 140 — print_qa_reports table exists', () => {
    const row = db.prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='print_qa_reports'`,
    ).get();
    assert.ok(row, 'print_qa_reports table should exist');
  });

  it('20. migration 140 — rip_jobs table exists', () => {
    const row = db.prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='rip_jobs'`,
    ).get();
    assert.ok(row, 'rip_jobs table should exist');
  });

  it('21. migration 140 — print quota seeded', () => {
    const row = db.prepare(
      `SELECT * FROM derivative_quota_config WHERE quota_id = 'q_print_v1'`,
    ).get() as any;
    assert.ok(row, 'q_print_v1 quota should be seeded');
    assert.equal(row.max_concurrent, 3);
    assert.equal(row.max_per_hour, 30);
    assert.equal(row.max_per_day, 300);
  });

  it('22. migration 140 — print config keys seeded', () => {
    const keys = ['print_worker_enabled', 'print_default_ppi', 'print_default_format',
      'print_max_source_pixels', 'print_color_policy'];
    for (const key of keys) {
      const row = db.prepare(
        `SELECT config_value FROM derivative_global_config WHERE config_key = ?`,
      ).get(key) as any;
      assert.ok(row, `Config key '${key}' should be seeded`);
    }
  });

  it('23. migration 140 — derivative_job_queue accepts print.v1', () => {
    const personId = randomUUID();
    const testMasterId = randomUUID();
    const now = new Date().toISOString();

    // Seed person + master for FK
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'Test', ?, ?)`,
    ).run(personId, now, now);
    db.prepare(
      `INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'Test', 'era1', 'captured', 'active_circulation', 'hash1', ?, ?)`,
    ).run(testMasterId, personId, now, now);

    const jobId = randomUUID();
    db.prepare(`
      INSERT INTO derivative_job_queue (
        job_id, job_type, master_id, priority, state,
        idempotency_key, payload_json, created_at, updated_at
      ) VALUES (?, 'print.v1', ?, 6, 'pending', ?, '{}', ?, ?)
    `).run(jobId, testMasterId, `test_print_${jobId}`, now, now);

    const row = db.prepare(
      `SELECT job_type FROM derivative_job_queue WHERE job_id = ?`,
    ).get(jobId) as any;
    assert.equal(row.job_type, 'print.v1');

    // Cleanup
    db.prepare('DELETE FROM derivative_job_queue WHERE job_id = ?').run(jobId);
  });
});
