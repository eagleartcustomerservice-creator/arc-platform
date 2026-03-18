/**
 * Derivative Pipeline — Comprehensive Lifecycle & Delivery API Tests
 *
 * Covers the full asset_derivatives registry lifecycle (migration 136),
 * planner row creation, renderer status transitions, delivery query shape,
 * backfill idempotency, and migration verification.
 *
 * Coverage:
 *  1.  Insert queued derivative, verify it exists
 *  2.  Transition queued -> rendering
 *  3.  Transition rendering -> ready with all output fields
 *  4.  Transition to failed with error_code + error_detail
 *  5.  UNIQUE(master_id, spec_key) constraint prevents duplicates
 *  6.  ON CONFLICT re-queue: failed derivative resets to queued
 *  7.  Foreign key reference (master_id -> master_assets) checked when FK ON
 *  8.  Verify all 25 columns from PRAGMA table_info
 *  9.  Planner: asset_derivatives rows exist after plan-style insert
 * 10.  Planner: each row has status=queued, plan_job_id, source_sha256
 * 11.  Planner: re-planning is idempotent (ON CONFLICT does not duplicate)
 * 12.  Planner: non-eligible assets produce no rows
 * 13.  Renderer: queued -> rendering transition
 * 14.  Renderer: rendering -> ready populates all output fields
 * 15.  Renderer: rendering -> failed sets error_code + error_detail
 * 16.  Delivery: query returns derivatives joined with spec catalog
 * 17.  Delivery: ready derivatives have object_key, dimensions, format
 * 18.  Delivery: pending derivatives have status but no object_key
 * 19.  Delivery: failed derivatives have error_code
 * 20.  Delivery: summary counts (total, ready, pending, failed, all_ready)
 * 21.  Backfill: enqueueAnalyze returns a job_id
 * 22.  Backfill: second call with same hash returns null (idempotent)
 * 23.  Migration 136: asset_derivatives table exists with 25 columns
 * 24.  Migration 136: UNIQUE(master_id, spec_key) constraint exists
 * 25.  Migration 136: all status CHECK values work
 *
 * 25 tests.
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { DerivativeRenderingEngine } from '../../dist-app/services/derivativeRenderingEngine.js';

/* -- Silent logger (swallows all output) ------------------------------------ */

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

/* -- DB seed helpers -------------------------------------------------------- */

function seedPerson(db: any, personId: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
     VALUES (?, 'artist', 'Test Artist', ?, ?)`,
  ).run(personId, now, now);
}

function seedMaster(db: any, masterId: string, personId: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, 'Test Asset', 'era1', 'captured', 'active_circulation', 'abc123', ?, ?)`,
  ).run(masterId, personId, now, now);
}

function seedMediaFile(db: any, fileId: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO media_files (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at, storage_provider, bucket_name, object_key, is_immutable, retention_mode, is_deprecated)
     VALUES (?, 'test.jpg', 'test.jpg', 'image/jpeg', 1024, '/tmp/test.jpg', ?, 'local', 'test', ?, 1, 'immutable', 0)`,
  ).run(fileId, now, `masters/${fileId.slice(0, 2)}/${fileId.slice(2, 4)}/${fileId}.jpg`);
}

function insertDerivative(db: any, opts: {
  derivativeId?: string;
  masterId: string;
  specKey: string;
  status?: string;
  sourceFileId?: string;
  sourceSha256?: string;
  planJobId?: string;
  renderJobId?: string;
  outputFileId?: string;
  objectKey?: string;
  outputSha256?: string;
  widthPx?: number;
  heightPx?: number;
  fileSizeBytes?: number;
  format?: string;
  colorspace?: string;
  errorCode?: string;
  errorDetail?: string;
  renderedAt?: string;
}): string {
  const id = opts.derivativeId || randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO asset_derivatives (
      derivative_id, master_id, spec_key, spec_version, status,
      source_file_id, source_sha256,
      output_file_id, object_key, output_sha256,
      width_px, height_px, file_size_bytes, format, colorspace,
      error_code, error_detail,
      plan_job_id, render_job_id,
      created_at, updated_at, rendered_at
    ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    opts.masterId,
    opts.specKey,
    opts.status || 'queued',
    opts.sourceFileId || null,
    opts.sourceSha256 || null,
    opts.outputFileId || null,
    opts.objectKey || null,
    opts.outputSha256 || null,
    opts.widthPx ?? null,
    opts.heightPx ?? null,
    opts.fileSizeBytes ?? null,
    opts.format || null,
    opts.colorspace || null,
    opts.errorCode || null,
    opts.errorDetail || null,
    opts.planJobId || null,
    opts.renderJobId || null,
    now,
    now,
    opts.renderedAt || null,
  );
  return id;
}

/* -- Shared state ----------------------------------------------------------- */

let db: any;
const personId = randomUUID();

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  seedPerson(db, personId);
});

after(() => {
  db?.close();
});

/* ===========================================================================
   1. asset_derivatives registry lifecycle (8 tests)
   =========================================================================== */

describe('asset_derivatives registry lifecycle', () => {
  let masterId: string;
  let fileId: string;

  beforeEach(() => {
    db.prepare('DELETE FROM asset_derivatives').run();
    masterId = randomUUID();
    fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);
  });

  it('1. insert queued derivative, verify it exists', () => {
    const id = insertDerivative(db, {
      masterId,
      specKey: 'thumb_512',
      status: 'queued',
      sourceFileId: fileId,
      sourceSha256: 'sha256_source_1',
    });

    const row = db.prepare('SELECT * FROM asset_derivatives WHERE derivative_id = ?').get(id) as any;
    assert.ok(row, 'Row should exist');
    assert.equal(row.master_id, masterId);
    assert.equal(row.spec_key, 'thumb_512');
    assert.equal(row.status, 'queued');
    assert.equal(row.source_file_id, fileId);
    assert.equal(row.source_sha256, 'sha256_source_1');
    assert.equal(row.output_file_id, null);
    assert.equal(row.object_key, null);
    assert.equal(row.renderer_version, 'sharp-v1');
  });

  it('2. transition queued -> rendering', () => {
    const id = insertDerivative(db, { masterId, specKey: 'thumb_512', status: 'queued' });
    const renderJobId = randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE asset_derivatives
      SET status = 'rendering', render_job_id = ?, updated_at = ?
      WHERE derivative_id = ?
    `).run(renderJobId, now, id);

    const row = db.prepare('SELECT status, render_job_id FROM asset_derivatives WHERE derivative_id = ?').get(id) as any;
    assert.equal(row.status, 'rendering');
    assert.equal(row.render_job_id, renderJobId);
  });

  it('3. transition rendering -> ready with all output fields populated', () => {
    const id = insertDerivative(db, { masterId, specKey: 'card_1200', status: 'rendering' });
    const outputFileId = randomUUID();
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE asset_derivatives
      SET status = 'ready',
          output_file_id = ?, object_key = ?, output_sha256 = ?,
          width_px = ?, height_px = ?, file_size_bytes = ?,
          format = ?, colorspace = ?,
          rendered_at = ?, updated_at = ?
      WHERE derivative_id = ?
    `).run(
      outputFileId, 'derivatives/card/abc.jpg', 'sha256_output_1',
      1200, 900, 245760,
      'jpeg', 'srgb',
      now, now, id,
    );

    const row = db.prepare('SELECT * FROM asset_derivatives WHERE derivative_id = ?').get(id) as any;
    assert.equal(row.status, 'ready');
    assert.equal(row.output_file_id, outputFileId);
    assert.equal(row.object_key, 'derivatives/card/abc.jpg');
    assert.equal(row.output_sha256, 'sha256_output_1');
    assert.equal(row.width_px, 1200);
    assert.equal(row.height_px, 900);
    assert.equal(row.file_size_bytes, 245760);
    assert.equal(row.format, 'jpeg');
    assert.equal(row.colorspace, 'srgb');
    assert.ok(row.rendered_at, 'rendered_at should be set');
  });

  it('4. transition to failed with error_code + error_detail', () => {
    const id = insertDerivative(db, { masterId, specKey: 'hero_2400', status: 'rendering' });
    const now = new Date().toISOString();

    db.prepare(`
      UPDATE asset_derivatives
      SET status = 'failed', error_code = ?, error_detail = ?, updated_at = ?
      WHERE derivative_id = ?
    `).run('sharp_decode_error', 'Input buffer contains unsupported image format', now, id);

    const row = db.prepare('SELECT status, error_code, error_detail FROM asset_derivatives WHERE derivative_id = ?').get(id) as any;
    assert.equal(row.status, 'failed');
    assert.equal(row.error_code, 'sharp_decode_error');
    assert.ok(row.error_detail.includes('unsupported image format'));
  });

  it('5. UNIQUE(master_id, spec_key) prevents duplicates', () => {
    insertDerivative(db, { masterId, specKey: 'thumb_512' });

    assert.throws(() => {
      insertDerivative(db, { masterId, specKey: 'thumb_512' });
    }, (err: any) => {
      return err.message.includes('UNIQUE constraint failed');
    });
  });

  it('6. UPDATE re-queue: failed derivative resets to queued', () => {
    const failedId = insertDerivative(db, {
      masterId,
      specKey: 'thumb_512',
      status: 'failed',
      errorCode: 'timeout',
      errorDetail: 'Render timed out after 60s',
    });

    const newPlanJobId = randomUUID();
    const now = new Date().toISOString();

    // With partial unique index (WHERE is_active = 1), use UPDATE to reset
    db.prepare(`
      UPDATE asset_derivatives SET
        status = 'queued',
        error_code = NULL,
        error_detail = NULL,
        source_sha256 = 'new_sha256',
        plan_job_id = ?,
        updated_at = ?
      WHERE master_id = ? AND spec_key = 'thumb_512' AND is_active = 1
    `).run(newPlanJobId, now, masterId);

    const row = db.prepare('SELECT * FROM asset_derivatives WHERE master_id = ? AND spec_key = ?').get(masterId, 'thumb_512') as any;
    assert.equal(row.derivative_id, failedId, 'Should keep original derivative_id');
    assert.equal(row.status, 'queued');
    assert.equal(row.error_code, null, 'error_code should be cleared');
    assert.equal(row.error_detail, null, 'error_detail should be cleared');
    assert.equal(row.source_sha256, 'new_sha256');
    assert.equal(row.plan_job_id, newPlanJobId);
  });

  it('7. foreign key reference checked when FK ON', () => {
    db.pragma('foreign_keys = ON');
    try {
      assert.throws(() => {
        insertDerivative(db, {
          masterId: 'nonexistent-master-id',
          specKey: 'thumb_512',
        });
      }, (err: any) => {
        return err.message.includes('FOREIGN KEY constraint failed');
      });
    } finally {
      db.pragma('foreign_keys = OFF');
    }
  });

  it('8. verify all 32 columns from PRAGMA table_info', () => {
    const cols = db.pragma('table_info(asset_derivatives)') as any[];
    assert.equal(cols.length, 32, `Expected 32 columns, got ${cols.length}`);

    const expectedColumns = [
      'derivative_id', 'master_id', 'spec_key', 'spec_version', 'status',
      'source_file_id', 'source_sha256',
      'output_file_id', 'object_key', 'output_sha256',
      'width_px', 'height_px', 'file_size_bytes', 'format', 'colorspace',
      'error_code', 'error_detail',
      'render_params_hash', 'renderer_version',
      // Governance columns (migration 138)
      'renderer_commit', 'watermark_template_hash', 'policy_hash',
      'derivative_identity_hash', 'versioned_object_key',
      'is_active', 'supersedes_derivative_id',
      'plan_job_id', 'render_job_id',
      'created_at', 'updated_at', 'rendered_at', 'validated_at',
    ];

    const actualNames = cols.map((c: any) => c.name);
    for (const col of expectedColumns) {
      assert.ok(actualNames.includes(col), `Missing column: ${col}`);
    }
  });
});

/* ===========================================================================
   2. Planner creates asset_derivatives rows (4 tests)
   =========================================================================== */

describe('Planner creates asset_derivatives rows', () => {
  let masterId: string;
  let fileId: string;
  let engine: InstanceType<typeof DerivativeRenderingEngine>;

  beforeEach(() => {
    db.prepare('DELETE FROM asset_derivatives').run();
    masterId = randomUUID();
    fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);
    engine = new DerivativeRenderingEngine(db, {}, silent);
  });

  it('9. after plan-style insert, asset_derivatives rows exist for each planned spec', () => {
    // Simulate what processPlan does: get active specs, insert queued rows
    const specs = engine.getActiveSpecs();
    const planJobId = randomUUID();
    const sourceSha256 = 'sha256_plan_source_1';

    for (const spec of specs) {
      insertDerivative(db, {
        masterId,
        specKey: spec.spec_key,
        status: 'queued',
        sourceFileId: fileId,
        sourceSha256,
        planJobId,
      });
    }

    const rows = db.prepare('SELECT * FROM asset_derivatives WHERE master_id = ?').all(masterId) as any[];
    assert.equal(rows.length, 5, 'Should have 5 derivatives (one per active spec including tiles_v1)');

    const specKeys = rows.map((r: any) => r.spec_key).sort();
    assert.deepEqual(specKeys, ['card_1200', 'hero_2400', 'preview_watermarked_2000', 'thumb_512', 'tiles_v1']);
  });

  it('10. each planned row has status=queued, plan_job_id set, source_sha256 set', () => {
    const planJobId = randomUUID();
    const sourceSha256 = 'sha256_plan_source_2';

    const specs = engine.getActiveSpecs();
    for (const spec of specs) {
      insertDerivative(db, {
        masterId,
        specKey: spec.spec_key,
        status: 'queued',
        sourceFileId: fileId,
        sourceSha256,
        planJobId,
      });
    }

    const rows = db.prepare('SELECT * FROM asset_derivatives WHERE master_id = ?').all(masterId) as any[];
    for (const row of rows) {
      assert.equal(row.status, 'queued', `Derivative ${row.spec_key} should be queued`);
      assert.equal(row.plan_job_id, planJobId, `Derivative ${row.spec_key} should have plan_job_id`);
      assert.equal(row.source_sha256, sourceSha256, `Derivative ${row.spec_key} should have source_sha256`);
      assert.equal(row.source_file_id, fileId, `Derivative ${row.spec_key} should have source_file_id`);
    }
  });

  it('11. re-planning is idempotent via UPDATE on active pointer', () => {
    const planJobId1 = randomUUID();
    const planJobId2 = randomUUID();
    const now = new Date().toISOString();

    // First plan
    insertDerivative(db, {
      masterId,
      specKey: 'thumb_512',
      status: 'queued',
      sourceSha256: 'sha256_v1',
      planJobId: planJobId1,
    });

    // Re-plan via UPDATE on the active derivative (active pointer semantics)
    db.prepare(`
      UPDATE asset_derivatives SET
        source_sha256 = 'sha256_v2',
        plan_job_id = ?,
        updated_at = ?
      WHERE master_id = ? AND spec_key = 'thumb_512' AND is_active = 1
    `).run(planJobId2, now, masterId);

    // Should still have exactly one row
    const rows = db.prepare('SELECT * FROM asset_derivatives WHERE master_id = ? AND spec_key = ?').all(masterId, 'thumb_512') as any[];
    assert.equal(rows.length, 1, 'Should have exactly one row (no duplicate)');
    assert.equal(rows[0].plan_job_id, planJobId2, 'plan_job_id should be updated to the re-plan');
    assert.equal(rows[0].source_sha256, 'sha256_v2', 'source_sha256 should be updated');
  });

  it('12. non-eligible assets (format_class != derivative_eligible) produce no rows', () => {
    // Simulate planner logic: only insert for derivative_eligible assets
    const formatClass = 'archive_only'; // e.g. RAW file

    const specs = engine.getActiveSpecs();
    let insertedCount = 0;

    for (const spec of specs) {
      // Planner checks: spec.requires_format_class must match format_class
      if (spec.requires_format_class === formatClass || spec.requires_format_class === 'any') {
        insertDerivative(db, { masterId, specKey: spec.spec_key });
        insertedCount++;
      }
      // All seeded specs require 'derivative_eligible', so none match 'archive_only'
    }

    assert.equal(insertedCount, 0, 'No specs should match archive_only format_class');
    const rows = db.prepare('SELECT * FROM asset_derivatives WHERE master_id = ?').all(masterId) as any[];
    assert.equal(rows.length, 0, 'No asset_derivatives rows should exist for non-eligible assets');
  });
});

/* ===========================================================================
   3. Renderer updates asset_derivatives status (3 tests)
   =========================================================================== */

describe('Renderer updates asset_derivatives status', () => {
  let masterId: string;
  let fileId: string;

  beforeEach(() => {
    db.prepare('DELETE FROM asset_derivatives').run();
    masterId = randomUUID();
    fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);
  });

  it('13. queued -> rendering transition works', () => {
    const id = insertDerivative(db, {
      masterId,
      specKey: 'thumb_512',
      status: 'queued',
      sourceFileId: fileId,
      sourceSha256: 'sha256_src',
    });

    const renderJobId = randomUUID();
    const now = new Date().toISOString();

    const result = db.prepare(`
      UPDATE asset_derivatives
      SET status = 'rendering', render_job_id = ?, updated_at = ?
      WHERE derivative_id = ? AND status = 'queued'
    `).run(renderJobId, now, id);

    assert.equal(result.changes, 1, 'Should update exactly one row');

    const row = db.prepare('SELECT * FROM asset_derivatives WHERE derivative_id = ?').get(id) as any;
    assert.equal(row.status, 'rendering');
    assert.equal(row.render_job_id, renderJobId);
    assert.equal(row.output_file_id, null, 'Output not yet populated');
    assert.equal(row.rendered_at, null, 'Not yet rendered');
  });

  it('14. rendering -> ready populates all output fields', () => {
    const id = insertDerivative(db, {
      masterId,
      specKey: 'hero_2400',
      status: 'rendering',
      sourceFileId: fileId,
      sourceSha256: 'sha256_src_hero',
    });

    const outputFileId = randomUUID();
    const now = new Date().toISOString();
    const paramsHash = createHash('sha256').update('{"max_width":2400}').digest('hex').slice(0, 16);

    const result = db.prepare(`
      UPDATE asset_derivatives
      SET status = 'ready',
          output_file_id = ?,
          object_key = ?,
          output_sha256 = ?,
          width_px = ?,
          height_px = ?,
          file_size_bytes = ?,
          format = ?,
          colorspace = ?,
          render_params_hash = ?,
          rendered_at = ?,
          updated_at = ?
      WHERE derivative_id = ? AND status = 'rendering'
    `).run(
      outputFileId,
      'derivatives/hero/sha256abc.jpg',
      'sha256_output_hero',
      2400, 1800, 512000,
      'jpeg', 'srgb',
      paramsHash,
      now, now, id,
    );

    assert.equal(result.changes, 1);

    const row = db.prepare('SELECT * FROM asset_derivatives WHERE derivative_id = ?').get(id) as any;
    assert.equal(row.status, 'ready');
    assert.equal(row.output_file_id, outputFileId);
    assert.equal(row.object_key, 'derivatives/hero/sha256abc.jpg');
    assert.equal(row.output_sha256, 'sha256_output_hero');
    assert.equal(row.width_px, 2400);
    assert.equal(row.height_px, 1800);
    assert.equal(row.file_size_bytes, 512000);
    assert.equal(row.format, 'jpeg');
    assert.equal(row.colorspace, 'srgb');
    assert.equal(row.render_params_hash, paramsHash);
    assert.ok(row.rendered_at, 'rendered_at should be set');
    assert.equal(row.error_code, null, 'No error on success');
    assert.equal(row.error_detail, null, 'No error detail on success');
  });

  it('15. rendering -> failed sets error_code + error_detail', () => {
    const id = insertDerivative(db, {
      masterId,
      specKey: 'preview_watermarked_2000',
      status: 'rendering',
    });

    const now = new Date().toISOString();

    const result = db.prepare(`
      UPDATE asset_derivatives
      SET status = 'failed',
          error_code = ?,
          error_detail = ?,
          updated_at = ?
      WHERE derivative_id = ? AND status = 'rendering'
    `).run('sharp_oom', 'Out of memory during resize: 200MP source', now, id);

    assert.equal(result.changes, 1);

    const row = db.prepare('SELECT * FROM asset_derivatives WHERE derivative_id = ?').get(id) as any;
    assert.equal(row.status, 'failed');
    assert.equal(row.error_code, 'sharp_oom');
    assert.ok(row.error_detail.includes('Out of memory'));
    assert.equal(row.output_file_id, null, 'No output on failure');
    assert.equal(row.rendered_at, null, 'No rendered_at on failure');
  });
});

/* ===========================================================================
   4. Delivery API shape (5 tests)
   =========================================================================== */

describe('Delivery API query shape', () => {
  let masterId: string;
  let fileId: string;

  before(() => {
    db.prepare('DELETE FROM asset_derivatives').run();
    masterId = randomUUID();
    fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);

    // Create derivatives in various states
    insertDerivative(db, {
      masterId,
      specKey: 'thumb_512',
      status: 'ready',
      sourceFileId: fileId,
      sourceSha256: 'sha256_src',
      outputFileId: randomUUID(),
      objectKey: 'derivatives/thumb/abc.jpg',
      outputSha256: 'sha256_out_thumb',
      widthPx: 512,
      heightPx: 384,
      fileSizeBytes: 48000,
      format: 'jpeg',
      colorspace: 'srgb',
      renderedAt: new Date().toISOString(),
    });

    insertDerivative(db, {
      masterId,
      specKey: 'card_1200',
      status: 'ready',
      sourceFileId: fileId,
      sourceSha256: 'sha256_src',
      outputFileId: randomUUID(),
      objectKey: 'derivatives/card/def.jpg',
      outputSha256: 'sha256_out_card',
      widthPx: 1200,
      heightPx: 900,
      fileSizeBytes: 195000,
      format: 'jpeg',
      colorspace: 'srgb',
      renderedAt: new Date().toISOString(),
    });

    insertDerivative(db, {
      masterId,
      specKey: 'hero_2400',
      status: 'queued',
      sourceFileId: fileId,
      sourceSha256: 'sha256_src',
    });

    insertDerivative(db, {
      masterId,
      specKey: 'preview_watermarked_2000',
      status: 'failed',
      sourceFileId: fileId,
      sourceSha256: 'sha256_src',
      errorCode: 'sharp_decode_error',
      errorDetail: 'Corrupt source data',
    });
  });

  it('16. query returns derivatives joined with spec catalog', () => {
    const rows = db.prepare(`
      SELECT ad.*, dsc.display_name, dsc.family, dsc.description AS spec_description
      FROM asset_derivatives ad
      JOIN derivative_spec_catalog dsc ON dsc.spec_key = ad.spec_key
      WHERE ad.master_id = ?
      ORDER BY dsc.sort_order ASC
    `).all(masterId) as any[];

    assert.equal(rows.length, 4, 'Should return all 4 derivatives');
    // Verify join brought in spec catalog fields
    assert.ok(rows[0].display_name, 'display_name from spec catalog should be present');
    assert.ok(rows[0].family, 'family from spec catalog should be present');
    // First by sort_order should be thumb_512 (sort_order=10)
    assert.equal(rows[0].spec_key, 'thumb_512');
    assert.equal(rows[0].display_name, 'Thumbnail 512');
    assert.equal(rows[0].family, 'marketplace');
  });

  it('17. ready derivatives have object_key, dimensions, format', () => {
    const readyRows = db.prepare(`
      SELECT * FROM asset_derivatives
      WHERE master_id = ? AND status = 'ready'
    `).all(masterId) as any[];

    assert.equal(readyRows.length, 2, 'Should have 2 ready derivatives');

    for (const row of readyRows) {
      assert.ok(row.object_key, `Ready derivative ${row.spec_key} should have object_key`);
      assert.ok(row.width_px > 0, `Ready derivative ${row.spec_key} should have width_px`);
      assert.ok(row.height_px > 0, `Ready derivative ${row.spec_key} should have height_px`);
      assert.ok(row.format, `Ready derivative ${row.spec_key} should have format`);
      assert.ok(row.file_size_bytes > 0, `Ready derivative ${row.spec_key} should have file_size_bytes`);
      assert.ok(row.output_sha256, `Ready derivative ${row.spec_key} should have output_sha256`);
      assert.ok(row.rendered_at, `Ready derivative ${row.spec_key} should have rendered_at`);
    }
  });

  it('18. pending derivatives have status but no object_key', () => {
    const pendingRows = db.prepare(`
      SELECT * FROM asset_derivatives
      WHERE master_id = ? AND status IN ('queued', 'rendering', 'validating')
    `).all(masterId) as any[];

    assert.equal(pendingRows.length, 1, 'Should have 1 pending derivative (queued hero_2400)');
    const row = pendingRows[0];
    assert.equal(row.spec_key, 'hero_2400');
    assert.equal(row.status, 'queued');
    assert.equal(row.object_key, null, 'Pending derivative should not have object_key');
    assert.equal(row.output_file_id, null, 'Pending derivative should not have output_file_id');
    assert.equal(row.width_px, null, 'Pending derivative should not have width_px');
    assert.equal(row.format, null, 'Pending derivative should not have format');
  });

  it('19. failed derivatives have error_code', () => {
    const failedRows = db.prepare(`
      SELECT * FROM asset_derivatives
      WHERE master_id = ? AND status = 'failed'
    `).all(masterId) as any[];

    assert.equal(failedRows.length, 1, 'Should have 1 failed derivative');
    const row = failedRows[0];
    assert.equal(row.spec_key, 'preview_watermarked_2000');
    assert.equal(row.error_code, 'sharp_decode_error');
    assert.ok(row.error_detail.includes('Corrupt source data'));
    assert.equal(row.output_file_id, null, 'Failed derivative should not have output');
    assert.equal(row.object_key, null, 'Failed derivative should not have object_key');
  });

  it('20. summary counts (total, ready, pending, failed, all_ready) computed correctly', () => {
    const summaryRow = db.prepare(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'ready' THEN 1 ELSE 0 END) AS ready,
        SUM(CASE WHEN status IN ('queued', 'rendering', 'validating') THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
        CASE
          WHEN COUNT(*) = SUM(CASE WHEN status = 'ready' THEN 1 ELSE 0 END)
          THEN 1 ELSE 0
        END AS all_ready
      FROM asset_derivatives
      WHERE master_id = ?
    `).get(masterId) as any;

    assert.equal(summaryRow.total, 4, 'total = 4');
    assert.equal(summaryRow.ready, 2, 'ready = 2');
    assert.equal(summaryRow.pending, 1, 'pending = 1');
    assert.equal(summaryRow.failed, 1, 'failed = 1');
    assert.equal(summaryRow.all_ready, 0, 'all_ready should be 0 (not all are ready)');

    // Verify all_ready becomes 1 when all are ready
    db.prepare(`UPDATE asset_derivatives SET status = 'ready' WHERE master_id = ?`).run(masterId);
    const allReadyRow = db.prepare(`
      SELECT
        CASE
          WHEN COUNT(*) = SUM(CASE WHEN status = 'ready' THEN 1 ELSE 0 END)
          THEN 1 ELSE 0
        END AS all_ready
      FROM asset_derivatives
      WHERE master_id = ?
    `).get(masterId) as any;
    assert.equal(allReadyRow.all_ready, 1, 'all_ready should be 1 when all derivatives are ready');
  });
});

/* ===========================================================================
   5. Backfill pattern (2 tests)
   =========================================================================== */

describe('Backfill pattern', () => {
  let engine: InstanceType<typeof DerivativeRenderingEngine>;
  let masterId: string;

  before(() => {
    engine = new DerivativeRenderingEngine(db, {}, silent);
    masterId = randomUUID();
    seedMaster(db, masterId, personId);
  });

  const backfillHash = 'sha256_backfill_' + randomUUID().slice(0, 8);

  it('21. enqueueAnalyze for an existing master returns a job_id', () => {
    const jobId = engine.enqueueAnalyze({
      masterId,
      fileId: randomUUID(),
      objectKey: 'masters/ab/cd/backfill.jpg',
      contentHashSha256: backfillHash,
      mimeType: 'image/jpeg',
      originalFilename: 'backfill.jpg',
      triggeredBy: 'backfill',
    });

    assert.ok(jobId, 'Should return a job_id');
    assert.equal(typeof jobId, 'string');
    assert.equal(jobId!.length, 36, 'Should be a UUID');

    // Verify the job was created in the queue
    const row = db.prepare('SELECT * FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
    assert.ok(row, 'Job row should exist in queue');
    assert.equal(row.job_type, 'analyze.v1');
    assert.equal(row.master_id, masterId);
    assert.equal(row.state, 'pending');
    assert.equal(row.triggered_by, 'backfill');
  });

  it('22. second call with same hash returns null (idempotent)', () => {
    const duplicate = engine.enqueueAnalyze({
      masterId,
      fileId: randomUUID(),
      objectKey: 'masters/ab/cd/backfill.jpg',
      contentHashSha256: backfillHash, // same hash as test 21
      mimeType: 'image/jpeg',
      originalFilename: 'backfill.jpg',
      triggeredBy: 'backfill',
    });

    assert.equal(duplicate, null, 'Duplicate backfill should return null');
  });
});

/* ===========================================================================
   6. Migration 136 verification (3 tests)
   =========================================================================== */

describe('Migration 136 — asset_derivatives registry', () => {

  it('23. asset_derivatives table exists with 32 columns', () => {
    const cols = db.pragma('table_info(asset_derivatives)') as any[];
    assert.equal(cols.length, 32, `Expected 32 columns, got ${cols.length}`);

    // Verify key columns and their types
    const colMap: Record<string, any> = {};
    for (const c of cols) {
      colMap[c.name] = c;
    }

    // Primary key
    assert.equal(colMap['derivative_id'].type, 'TEXT');
    // NOT NULL columns
    assert.equal(colMap['master_id'].notnull, 1);
    assert.equal(colMap['spec_key'].notnull, 1);
    assert.equal(colMap['spec_version'].notnull, 1);
    assert.equal(colMap['status'].notnull, 1);
    assert.equal(colMap['renderer_version'].notnull, 1);
    assert.equal(colMap['created_at'].notnull, 1);
    assert.equal(colMap['updated_at'].notnull, 1);

    // Nullable output fields
    assert.equal(colMap['output_file_id'].notnull, 0);
    assert.equal(colMap['object_key'].notnull, 0);
    assert.equal(colMap['width_px'].notnull, 0);
    assert.equal(colMap['height_px'].notnull, 0);
    assert.equal(colMap['error_code'].notnull, 0);
    assert.equal(colMap['error_detail'].notnull, 0);
    assert.equal(colMap['rendered_at'].notnull, 0);
    assert.equal(colMap['validated_at'].notnull, 0);

    // Default values
    assert.equal(colMap['spec_version'].dflt_value, '1');
    assert.equal(colMap['status'].dflt_value, "'queued'");
    assert.equal(colMap['renderer_version'].dflt_value, "'sharp-v1'");
  });

  it('24. UNIQUE(master_id, spec_key) constraint exists', () => {
    const indexes = db.pragma('index_list(asset_derivatives)') as any[];

    // Find unique indexes
    const uniqueIndexes = indexes.filter((i: any) => i.unique === 1);
    assert.ok(uniqueIndexes.length >= 1, 'Should have at least one unique index');

    // Verify at least one unique index covers (master_id, spec_key)
    let foundCompositeUnique = false;
    for (const idx of uniqueIndexes) {
      const cols = db.pragma(`index_info(${idx.name})`) as any[];
      const colNames = cols.map((c: any) => c.name);
      if (colNames.includes('master_id') && colNames.includes('spec_key') && colNames.length === 2) {
        foundCompositeUnique = true;
        break;
      }
    }
    assert.ok(foundCompositeUnique, 'Should have UNIQUE(master_id, spec_key) index');
  });

  it('25. all status CHECK constraint values work', () => {
    const validStatuses = ['queued', 'rendering', 'validating', 'ready', 'failed'];
    const testMasterId = randomUUID();
    seedMaster(db, testMasterId, personId);

    for (const status of validStatuses) {
      const specKey = `test_status_${status}`;
      // Use a unique spec_key per status to avoid UNIQUE conflicts
      const id = randomUUID();
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO asset_derivatives (derivative_id, master_id, spec_key, spec_version, status, created_at, updated_at)
        VALUES (?, ?, ?, 1, ?, ?, ?)
      `).run(id, testMasterId, specKey, status, now, now);

      const row = db.prepare('SELECT status FROM asset_derivatives WHERE derivative_id = ?').get(id) as any;
      assert.equal(row.status, status, `Status '${status}' should be valid`);
    }

    // Verify invalid status is rejected
    assert.throws(() => {
      db.prepare(`
        INSERT INTO asset_derivatives (derivative_id, master_id, spec_key, spec_version, status, created_at, updated_at)
        VALUES (?, ?, 'test_invalid', 1, 'invalid_status', ?, ?)
      `).run(randomUUID(), testMasterId, new Date().toISOString(), new Date().toISOString());
    }, (err: any) => {
      return err.message.includes('CHECK constraint failed');
    });

    // Cleanup
    db.prepare('DELETE FROM asset_derivatives WHERE master_id = ?').run(testMasterId);
  });
});
