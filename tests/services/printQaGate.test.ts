/**
 * Print QA Gate — Tests
 *
 * Covers:
 *  1.  validate — all checks pass when render matches spec
 *  2.  validate — geometry width mismatch fails
 *  3.  validate — geometry height mismatch fails
 *  4.  validate — ±2px tolerance passes for geometry
 *  5.  validate — profile mismatch fails
 *  6.  validate — sRGB always acceptable as profile
 *  7.  validate — border check passes when no borders
 *  8.  validate — border check fails when dimensions don't match
 *  9.  validate — SHA-256 hash validation passes for valid hash
 * 10.  validate — SHA-256 hash validation fails for short hash
 * 11.  validate — file size check fails for tiny files
 * 12.  saveReport — inserts into print_qa_reports with order_id FK
 *
 * 12 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { PrintQaGate } from '../../dist-app/services/printQaGate.js';
import type { PrintSpecV1, PrintRenderResult } from '../../dist-app/types/printDerivativeEngine.js';

/* ── Silent logger ─────────────────────────────────────────────────────────── */

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

/* ── Shared state ──────────────────────────────────────────────────────────── */

let db: any;

function makeSpec(overrides?: Partial<PrintSpecV1>): PrintSpecV1 {
  return {
    spec_version: 'printspec.v1',
    asset_id: randomUUID(),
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
    renderer_version: 'print-v1.0',
    ...overrides,
  };
}

function makeResult(overrides?: Partial<PrintRenderResult>): PrintRenderResult {
  return {
    object_key: 'orders/ord1/print/hash1/print-v1.0/print.tif',
    manifest_key: 'orders/ord1/print/hash1/print-v1.0/manifest.json',
    artifact_sha256: 'b'.repeat(64),
    width_px: 4800,  // 16 * 300
    height_px: 6000, // 20 * 300
    bytes: 57_600_000, // ~58MB for 4800x6000 16-bit TIFF
    profile_name: 'srgb',
    profile_hash: 'c'.repeat(16),
    duration_ms: 5000,
    ...overrides,
  };
}

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => {
  db?.close();
});

/* ── Tests ─────────────────────────────────────────────────────────────────── */

describe('PrintQaGate', () => {
  it('1. validate — all checks pass when render matches spec', () => {
    const gate = new PrintQaGate(db, silent);
    const spec = makeSpec();
    const result = makeResult();

    const report = gate.validate({
      orderId: randomUUID(),
      spec,
      renderResult: result,
    });

    assert.equal(report.passed, true);
    assert.equal(report.geometry_ok, true);
    assert.equal(report.profile_ok, true);
    assert.equal(report.border_ok, true);
    assert.equal(report.hash_recorded, true);
    assert.equal(report.failure_reason, null);
  });

  it('2. validate — geometry width mismatch fails', () => {
    const gate = new PrintQaGate(db, silent);
    const spec = makeSpec();
    const result = makeResult({ width_px: 4000 }); // Expected: 4800

    const report = gate.validate({
      orderId: randomUUID(),
      spec,
      renderResult: result,
    });

    assert.equal(report.passed, false);
    assert.equal(report.geometry_ok, false);
    assert.ok(report.failure_reason?.includes('width_geometry'));
  });

  it('3. validate — geometry height mismatch fails', () => {
    const gate = new PrintQaGate(db, silent);
    const spec = makeSpec();
    const result = makeResult({ height_px: 5000 }); // Expected: 6000

    const report = gate.validate({
      orderId: randomUUID(),
      spec,
      renderResult: result,
    });

    assert.equal(report.passed, false);
    assert.equal(report.geometry_ok, false);
    assert.ok(report.failure_reason?.includes('height_geometry'));
  });

  it('4. validate — ±2px tolerance passes for geometry', () => {
    const gate = new PrintQaGate(db, silent);
    const spec = makeSpec();
    // Off by 2 pixels in both dimensions
    const result = makeResult({ width_px: 4802, height_px: 5998 });

    const report = gate.validate({
      orderId: randomUUID(),
      spec,
      renderResult: result,
    });

    assert.equal(report.geometry_ok, true, 'Should pass with ±2px tolerance');
  });

  it('5. validate — profile mismatch fails', () => {
    const gate = new PrintQaGate(db, silent);
    const spec = makeSpec({ output_profile_ref: 'adobergb' });
    const result = makeResult({ profile_name: 'prophoto' }); // Expected: adobergb

    const report = gate.validate({
      orderId: randomUUID(),
      spec,
      renderResult: result,
    });

    assert.equal(report.profile_ok, false);
    assert.ok(report.failure_reason?.includes('icc_profile'));
  });

  it('6. validate — sRGB always acceptable as profile', () => {
    const gate = new PrintQaGate(db, silent);
    const spec = makeSpec({ output_profile_ref: 'some_custom_profile' });
    const result = makeResult({ profile_name: 'srgb' });

    const report = gate.validate({
      orderId: randomUUID(),
      spec,
      renderResult: result,
    });

    assert.equal(report.profile_ok, true, 'sRGB should always be acceptable');
  });

  it('7. validate — border check passes when no borders', () => {
    const gate = new PrintQaGate(db, silent);
    const spec = makeSpec({ border_policy: { mode: 'none' } });
    const result = makeResult();

    const report = gate.validate({
      orderId: randomUUID(),
      spec,
      renderResult: result,
    });

    assert.equal(report.border_ok, true);
  });

  it('8. validate — border check fails when dimensions dont include border', () => {
    const gate = new PrintQaGate(db, silent);
    const spec = makeSpec({
      border_policy: { mode: 'white_border', inches: 1 }, // 300px border on each side
    });
    // Result dimensions should be 4800+600=5400 x 6000+600=6600
    // But result has no border dimensions
    const result = makeResult({ width_px: 4800, height_px: 6000 });

    const report = gate.validate({
      orderId: randomUUID(),
      spec,
      renderResult: result,
    });

    assert.equal(report.border_ok, false);
  });

  it('9. validate — SHA-256 hash validation passes for valid hash', () => {
    const gate = new PrintQaGate(db, silent);
    const result = makeResult({ artifact_sha256: 'a'.repeat(64) });

    const report = gate.validate({
      orderId: randomUUID(),
      spec: makeSpec(),
      renderResult: result,
    });

    assert.equal(report.hash_recorded, true);
  });

  it('10. validate — SHA-256 hash validation fails for short hash', () => {
    const gate = new PrintQaGate(db, silent);
    const result = makeResult({ artifact_sha256: 'abc123' }); // Too short

    const report = gate.validate({
      orderId: randomUUID(),
      spec: makeSpec(),
      renderResult: result,
    });

    assert.equal(report.hash_recorded, false);
  });

  it('11. validate — file size check fails for tiny files', () => {
    const gate = new PrintQaGate(db, silent);
    const result = makeResult({ bytes: 10 }); // Too small

    const report = gate.validate({
      orderId: randomUUID(),
      spec: makeSpec(),
      renderResult: result,
    });

    assert.equal(report.passed, false);
    assert.ok(report.failure_reason?.includes('file_size'));
  });

  /* ── saveReport ─────────────────────────────────────────────────────── */

  it('12. saveReport — inserts into print_qa_reports with order_id FK', () => {
    const gate = new PrintQaGate(db, silent);
    const orderId = randomUUID();

    // First insert a print derivative for FK (order_id is PK now)
    const now = new Date().toISOString();
    const specJson = JSON.stringify(makeSpec());
    db.prepare(`
      INSERT INTO order_print_derivatives (order_id, asset_id, master_sha256, print_spec_hash, print_spec_json, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'qa', ?, ?)
    `).run(orderId, randomUUID(), 'a'.repeat(64), 'hash_' + randomUUID(), specJson, now, now);

    const report = {
      passed: true,
      checks: [{ name: 'test', passed: true, expected: '100', actual: '100' }],
      geometry_ok: true,
      profile_ok: true,
      border_ok: true,
      hash_recorded: true,
      failure_reason: null,
    };

    const qaReportId = gate.saveReport(orderId, report);

    assert.ok(qaReportId, 'should return a qa_report_id');

    const row = db.prepare(
      'SELECT * FROM print_qa_reports WHERE qa_report_id = ?',
    ).get(qaReportId) as any;
    assert.ok(row);
    assert.equal(row.order_id, orderId, 'FK should be order_id');
    assert.equal(row.passed, 1);
    assert.equal(row.geometry_ok, 1);
    assert.equal(row.profile_ok, 1);
    assert.equal(row.border_ok, 1);
    assert.equal(row.hash_recorded, 1);
    assert.equal(row.failure_reason, null);
  });
});
