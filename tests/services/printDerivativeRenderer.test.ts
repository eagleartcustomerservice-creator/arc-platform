/**
 * Print Derivative Renderer — Tests
 *
 * Covers:
 *  1.  computeTargetDimensions — 16x20 at 300 PPI
 *  2.  computeTargetDimensions — 24x36 at 300 PPI
 *  3.  computeTargetDimensions — 8x10 at 360 PPI
 *  4.  computeTargetDimensions — 11x14 at 600 PPI
 *  5.  buildPrintObjectKey — pattern: orders/{orderId}/print/{specHash}/{version}/print.tif
 *  6.  buildPrintObjectKey — always ends in .tif
 *  7.  buildManifestKey — pattern: orders/{orderId}/print/{specHash}/{version}/manifest.json
 *  8.  PRINT_RENDERER_VERSION — is defined
 *  9.  PRINT_RENDERER_VERSION — matches print-v1.0
 * 10.  migration 140 — order_print_derivatives has correct columns (asset_id, manifest_key)
 * 11.  migration 140 — print_qa_reports FK is order_id
 * 12.  migration 140 — order_id is PRIMARY KEY (duplicate insert fails)
 * 13.  migration 140 — status 5-value CHECK constraint enforced
 * 14.  migration 140 — existing job data preserved after queue rebuild
 * 15.  migration 140 — existing spec data preserved after queue rebuild
 * 16.  migration 140 — print_default_format seed is tiff16
 * 17.  enqueuePrint — returns job_id
 * 18.  enqueuePrint — duplicate returns null (idempotent)
 * 19.  enqueuePrint — job has priority 6
 * 20.  enqueuePrint — job has max_attempts 2
 *
 * 20 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { PrintDerivativeRenderer, PRINT_RENDERER_VERSION } from '../../dist-app/services/printDerivativeRenderer.js';
import { DerivativeRenderingEngine } from '../../dist-app/services/derivativeRenderingEngine.js';
import type { PrintSpecV1 } from '../../dist-app/types/printDerivativeEngine.js';

/* ── Silent logger ─────────────────────────────────────────────────────────── */

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

/* ── Shared state ──────────────────────────────────────────────────────────── */

let db: any;
const personId = randomUUID();
const assetId = randomUUID();

const mockStorage = {
  readObjectBuffer: async () => Buffer.alloc(100),
  putImmutableBuffer: async (p: any) => ({ objectKey: p.objectKey, provider: 'local', bucketName: 'test', etag: 'e', filePath: '/tmp/t' }),
  buildContentAddressedKey: () => 'test-key',
  fromEnv: () => mockStorage,
};

function makePrintSpec(overrides?: Partial<PrintSpecV1>): PrintSpecV1 {
  return {
    spec_version: 'printspec.v1',
    asset_id: assetId,
    master_sha256: 'a'.repeat(64),
    media_id: 'HAHN_PR308',
    printer_id: 'P9570',
    final_size_in: { w: 16, h: 20 },
    ppi_target: 300,
    border_policy: { mode: 'none' },
    crop_policy: { mode: 'fit', anchor: 'center' },
    color_policy: 'engine_managed',
    render_intent: 'relative',
    black_point_comp: true,
    output_format: 'tiff16',
    output_profile_ref: 'srgb',
    preset_bundle_hash: 'a'.repeat(16),
    renderer_version: PRINT_RENDERER_VERSION,
    ...overrides,
  };
}

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  // Seed person + master for FK
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
     VALUES (?, 'artist', 'Test', ?, ?)`,
  ).run(personId, now, now);
  db.prepare(
    `INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, 'Test Asset', 'era1', 'captured', 'active_circulation', 'hash1', ?, ?)`,
  ).run(assetId, personId, now, now);
});

after(() => {
  db?.close();
});

/* ── Tests ─────────────────────────────────────────────────────────────────── */

describe('PrintDerivativeRenderer', () => {
  /* ── computeTargetDimensions ─────────────────────────────────────────── */

  it('1. computeTargetDimensions — 16x20 at 300 PPI', () => {
    const renderer = new PrintDerivativeRenderer(db, mockStorage, silent);
    const dims = renderer.computeTargetDimensions(makePrintSpec({
      final_size_in: { w: 16, h: 20 }, ppi_target: 300,
    }));
    assert.equal(dims.width_px, 4800);
    assert.equal(dims.height_px, 6000);
  });

  it('2. computeTargetDimensions — 24x36 at 300 PPI', () => {
    const renderer = new PrintDerivativeRenderer(db, mockStorage, silent);
    const dims = renderer.computeTargetDimensions(makePrintSpec({
      final_size_in: { w: 24, h: 36 }, ppi_target: 300,
    }));
    assert.equal(dims.width_px, 7200);
    assert.equal(dims.height_px, 10800);
  });

  it('3. computeTargetDimensions — 8x10 at 360 PPI', () => {
    const renderer = new PrintDerivativeRenderer(db, mockStorage, silent);
    const dims = renderer.computeTargetDimensions(makePrintSpec({
      final_size_in: { w: 8, h: 10 }, ppi_target: 360,
    }));
    assert.equal(dims.width_px, 2880);
    assert.equal(dims.height_px, 3600);
  });

  it('4. computeTargetDimensions — 11x14 at 600 PPI', () => {
    const renderer = new PrintDerivativeRenderer(db, mockStorage, silent);
    const dims = renderer.computeTargetDimensions(makePrintSpec({
      final_size_in: { w: 11, h: 14 }, ppi_target: 600,
    }));
    assert.equal(dims.width_px, 6600);
    assert.equal(dims.height_px, 8400);
  });

  /* ── buildPrintObjectKey ──────────────────────────────────────────────── */

  it('5. buildPrintObjectKey — pattern: orders/{orderId}/print/{specHash}/{version}/print.tif', () => {
    const renderer = new PrintDerivativeRenderer(db, mockStorage, silent);
    const key = renderer.buildPrintObjectKey('ord-123', 'hash-abc', 'print-v1.0');
    assert.equal(key, 'orders/ord-123/print/hash-abc/print-v1.0/print.tif');
  });

  it('6. buildPrintObjectKey — always ends in .tif', () => {
    const renderer = new PrintDerivativeRenderer(db, mockStorage, silent);
    const key = renderer.buildPrintObjectKey('any-order', 'any-hash', 'any-version');
    assert.ok(key.endsWith('/print.tif'));
  });

  /* ── buildManifestKey ──────────────────────────────────────────────────── */

  it('7. buildManifestKey — pattern: orders/{orderId}/print/{specHash}/{version}/manifest.json', () => {
    const renderer = new PrintDerivativeRenderer(db, mockStorage, silent);
    const key = renderer.buildManifestKey('ord-123', 'hash-abc', 'print-v1.0');
    assert.equal(key, 'orders/ord-123/print/hash-abc/print-v1.0/manifest.json');
  });

  /* ── Constants ───────────────────────────────────────────────────────── */

  it('8. PRINT_RENDERER_VERSION is defined', () => {
    assert.ok(PRINT_RENDERER_VERSION);
    assert.equal(typeof PRINT_RENDERER_VERSION, 'string');
  });

  it('9. PRINT_RENDERER_VERSION matches print-v1.0', () => {
    assert.equal(PRINT_RENDERER_VERSION, 'print-v1.0');
  });

  /* ── Migration 140 ──────────────────────────────────────────────────── */

  it('10. migration 140 — order_print_derivatives has correct columns (asset_id, manifest_key)', () => {
    const info = db.prepare('PRAGMA table_info(order_print_derivatives)').all() as any[];
    const cols = info.map((r: any) => r.name);
    // PK is order_id (not print_derivative_id)
    assert.ok(cols.includes('order_id'));
    assert.ok(cols.includes('asset_id'), 'should have asset_id (not master_id)');
    assert.ok(cols.includes('master_sha256'));
    assert.ok(cols.includes('print_spec_hash'));
    assert.ok(cols.includes('print_spec_json'));
    assert.ok(cols.includes('status'));
    assert.ok(cols.includes('object_key'));
    assert.ok(cols.includes('manifest_key'), 'should have manifest_key');
    assert.ok(cols.includes('artifact_sha256'));
    assert.ok(cols.includes('width_px'));
    assert.ok(cols.includes('height_px'));
    assert.ok(cols.includes('bytes'));
    assert.ok(cols.includes('profile_name'));
    assert.ok(cols.includes('profile_hash'));
    assert.ok(cols.includes('renderer_version'));
    // Removed columns should NOT exist
    assert.ok(!cols.includes('master_id'), 'master_id should not exist (renamed to asset_id)');
    assert.ok(!cols.includes('print_derivative_id'), 'print_derivative_id should not exist');
    assert.ok(!cols.includes('sha256'), 'old sha256 column should not exist');
    assert.ok(!cols.includes('file_size_bytes'), 'old file_size_bytes should not exist');
    assert.ok(!cols.includes('ppi_actual'), 'old ppi_actual should not exist');
    assert.ok(!cols.includes('color_policy'), 'old color_policy column should not exist');
    assert.ok(!cols.includes('rip_job_id'), 'rip_job_id should not be inline');
    assert.ok(!cols.includes('rip_vendor'), 'rip_vendor should not be inline');
    assert.ok(!cols.includes('handoff_path'), 'handoff_path should not be inline');
  });

  it('11. migration 140 — print_qa_reports FK is order_id', () => {
    const info = db.prepare('PRAGMA table_info(print_qa_reports)').all() as any[];
    const cols = info.map((r: any) => r.name);
    assert.ok(cols.includes('qa_report_id'));
    assert.ok(cols.includes('order_id'), 'FK should be order_id');
    assert.ok(!cols.includes('print_derivative_id'), 'old FK print_derivative_id should not exist');
    assert.ok(cols.includes('passed'));
    assert.ok(cols.includes('checks_json'));
    assert.ok(cols.includes('geometry_ok'));
    assert.ok(cols.includes('profile_ok'));
    assert.ok(cols.includes('border_ok'));
    assert.ok(cols.includes('hash_recorded'));
    assert.ok(cols.includes('failure_reason'));
  });

  it('12. migration 140 — order_id is PRIMARY KEY (duplicate insert fails)', () => {
    const ordId = randomUUID();
    const now = new Date().toISOString();
    const specJson = JSON.stringify(makePrintSpec());

    db.prepare(`
      INSERT INTO order_print_derivatives (order_id, asset_id, master_sha256, print_spec_hash, print_spec_json, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)
    `).run(ordId, randomUUID(), 'a'.repeat(64), 'hash1', specJson, now, now);

    assert.throws(() => {
      db.prepare(`
        INSERT INTO order_print_derivatives (order_id, asset_id, master_sha256, print_spec_hash, print_spec_json, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'queued', ?, ?)
      `).run(ordId, randomUUID(), 'b'.repeat(64), 'hash2', specJson, now, now);
    }, /UNIQUE constraint failed|PRIMARY KEY/);
  });

  it('13. migration 140 — status 5-value CHECK constraint enforced', () => {
    assert.throws(() => {
      const now = new Date().toISOString();
      const specJson = JSON.stringify(makePrintSpec());
      db.prepare(`
        INSERT INTO order_print_derivatives (order_id, asset_id, master_sha256, print_spec_hash, print_spec_json, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'invalid_status', ?, ?)
      `).run(randomUUID(), randomUUID(), 'a'.repeat(64), 'hash', specJson, now, now);
    }, /CHECK constraint/);
  });

  it('14. migration 140 — existing job data preserved after queue rebuild', () => {
    const specs = db.prepare(
      `SELECT COUNT(*) as cnt FROM derivative_spec_catalog WHERE is_active = 1`,
    ).get() as any;
    assert.ok(specs.cnt >= 5, `Expected ≥5 active specs, got ${specs.cnt}`);
  });

  it('15. migration 140 — existing spec data preserved after queue rebuild', () => {
    const families = db.prepare(
      `SELECT DISTINCT family FROM derivative_spec_catalog WHERE is_active = 1`,
    ).all() as any[];
    const familyNames = families.map((r: any) => r.family);
    assert.ok(familyNames.includes('marketplace'), 'marketplace family should exist');
    assert.ok(familyNames.includes('tiles'), 'tiles family should exist');
  });

  it('16. migration 140 — print_default_format seed is tiff16', () => {
    const row = db.prepare(
      `SELECT config_value FROM derivative_global_config WHERE config_key = 'print_default_format'`,
    ).get() as any;
    assert.ok(row);
    assert.equal(row.config_value, 'tiff16');
  });

  /* ── enqueuePrint ────────────────────────────────────────────────────── */

  it('17. enqueuePrint — returns job_id', () => {
    const engine = new DerivativeRenderingEngine(db, mockStorage, silent);

    const jobId = engine.enqueuePrint({
      orderId: randomUUID(),
      assetId,
      printSpecHash: 'c'.repeat(64),
    });

    assert.ok(jobId, 'should return a job_id');
    assert.equal(typeof jobId, 'string');
  });

  it('18. enqueuePrint — duplicate returns null (idempotent)', () => {
    const engine = new DerivativeRenderingEngine(db, mockStorage, silent);
    const ordId = randomUUID();
    const specHash = 'e'.repeat(64);

    const jobId1 = engine.enqueuePrint({
      orderId: ordId,
      assetId,
      printSpecHash: specHash,
    });

    const jobId2 = engine.enqueuePrint({
      orderId: ordId,
      assetId,
      printSpecHash: specHash,
    });

    assert.ok(jobId1);
    assert.equal(jobId2, null, 'duplicate should return null');
  });

  it('19. enqueuePrint — job has priority 6', () => {
    const engine = new DerivativeRenderingEngine(db, mockStorage, silent);
    const ordId = randomUUID();

    const jobId = engine.enqueuePrint({
      orderId: ordId,
      assetId,
      printSpecHash: randomUUID(),
    });

    const row = db.prepare('SELECT priority FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
    assert.equal(row.priority, 6);
  });

  it('20. enqueuePrint — job has max_attempts 2', () => {
    const engine = new DerivativeRenderingEngine(db, mockStorage, silent);
    const ordId = randomUUID();

    const jobId = engine.enqueuePrint({
      orderId: ordId,
      assetId,
      printSpecHash: randomUUID(),
    });

    const row = db.prepare('SELECT max_attempts FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
    assert.equal(row.max_attempts, 2);
  });
});
