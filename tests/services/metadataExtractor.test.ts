/**
 * MetadataExtractorService Tests
 *
 * Tests for confidence-gated metadata extraction from AI vision/OCR analysis.
 *
 * Confidence gates:
 *   - accept   : confidence >= 0.80
 *   - review   : 0.60 <= confidence < 0.80
 *   - reject   : confidence < 0.60
 *
 * Auto-promote to master_assets.metadata_json only when ALL fields accepted
 * (no review fields, no rejected fields).
 *
 * TODO fixed in this session:
 *   - getStats() avg_fields_accepted/pending/rejected now computed via
 *     AVG(json_array_length(...)) instead of hardcoded 0.
 *
 * Coverage:
 *  1.  extractFromVision() — all high-confidence fields → all accepted, auto_promoted=true
 *  2.  extractFromVision() — mixed confidence → accepted/review/rejected split correctly
 *  3.  extractFromVision() — low confidence fields → rejected, no revision created
 *  4.  extractFromVision() — accepted fields stored in metadata_extractions DB row
 *  5.  extractFromVision() — auto_promoted=false when review fields present
 *  6.  extractFromVision() — auto_promoted=true updates master_assets.metadata_json
 *  7.  extractFromVision() — result shape matches ExtractionResult interface
 *  8.  evaluateFields() — confidence >= 0.80 → accept decision (private via any cast)
 *  9.  evaluateFields() — confidence 0.60-0.79 → review decision
 * 10.  evaluateFields() — confidence < 0.60 → reject decision
 * 11.  getStats() — empty table returns 0s and empty by_source
 * 12.  getStats() — avg_fields_accepted computed from json_array_length (TODO fixed)
 * 13.  getStats() — by_source counts by source_type
 *
 * 13 tests.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { MetadataExtractorService } from '../../dist-app/services/metadataExtractor.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

// ─── Stub factories ────────────────────────────────────────────────────────────

/**
 * Vision service stub. Returns configurable metadata + confidence scores.
 * confidence values: 0.0-1.0 per field
 */
function makeVisionStub(
  metadata: Record<string, any>,
  confidenceScores: Record<string, number>,
): any {
  return {
    visionToMetadata: (_analysisId: string) => metadata,
    getConfidenceScores: (_analysisId: string) => confidenceScores,
  };
}

/**
 * Revision service stub. Tracks createRevision calls and returns a UUID.
 */
function makeRevisionStub(): any & { calls: any[] } {
  const stub = {
    calls: [] as any[],
    createRevision(masterId: string, fields: any, opts: any): string {
      const id = randomUUID();
      stub.calls.push({ masterId, fields, opts, id });
      return id;
    },
  };
  return stub;
}

// ─── Seed helpers ──────────────────────────────────────────────────────────────

function seedMaster(db: any, masterId: string) {
  const now = new Date().toISOString();
  const personId = `person-${masterId}`;
  db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, created_at) VALUES (?, ?, ?)`)
    .run(personId, 'Test Artist', now);
  db.prepare(`
    INSERT INTO master_assets (
      master_id, title, creator_person_id, era_id, state, lifecycle_phase,
      fingerprint_hash, asset_digest, is_certified, created_at, updated_at
    ) VALUES (?, ?, ?, 'era-test', 'captured', 'active_circulation', ?, ?, 0, ?, ?)
  `).run(masterId, `Artwork ${masterId}`, personId, 'a'.repeat(64), 'a'.repeat(64), now, now);
}

function seedExtractionRow(db: any, masterId: string, sourceType: 'vision' | 'ocr' | 'merged',
  acceptedCount: number, pendingCount: number, rejectedCount: number) {
  const now = new Date().toISOString();
  const accepted = Array.from({ length: acceptedCount }, (_, i) => `field_a${i}`);
  const pending = Array.from({ length: pendingCount }, (_, i) => `field_p${i}`);
  const rejected = Array.from({ length: rejectedCount }, (_, i) => `field_r${i}`);

  db.prepare(`
    INSERT INTO metadata_extractions (
      extraction_id, master_id, source_type,
      fields_accepted, fields_pending_review, fields_rejected,
      auto_promoted, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    randomUUID(), masterId, sourceType,
    JSON.stringify(accepted), JSON.stringify(pending), JSON.stringify(rejected),
    now,
  );
}

// ─── extractFromVision() ──────────────────────────────────────────────────────

describe('MetadataExtractorService — extractFromVision()', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  it('all high-confidence fields → all accepted, auto_promoted=true', () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const visionStub = makeVisionStub(
      { style: 'impressionism', medium: 'oil_on_canvas', subject: 'landscape' },
      { style: 0.92, medium: 0.95, subject: 0.88 }, // all >= 0.80
    );
    const revisionStub = makeRevisionStub();
    const svc = new MetadataExtractorService(db, visionStub, revisionStub, silent);

    const result = svc.extractFromVision(masterId, 'vision-analysis-id', 'operator-1');

    assert.deepEqual(result.fields_accepted.sort(), ['medium', 'style', 'subject'].sort());
    assert.deepEqual(result.fields_pending_review, []);
    assert.deepEqual(result.fields_rejected, []);
    assert.equal(result.auto_promoted, true);
    assert.ok(result.metadata_revision_id, 'should have revision ID');
    assert.equal(revisionStub.calls.length, 1);
  });

  it('mixed confidence → accepted/review/rejected split correctly', () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const visionStub = makeVisionStub(
      { style: 'impressionism', medium: 'oil_on_canvas', subject: 'landscape', color: 'blue' },
      {
        style: 0.92,    // accept (>= 0.80)
        medium: 0.70,   // review (0.60-0.79)
        subject: 0.50,  // reject (< 0.60)
        color: 0.85,    // accept
      },
    );
    const revisionStub = makeRevisionStub();
    const svc = new MetadataExtractorService(db, visionStub, revisionStub, silent);

    const result = svc.extractFromVision(masterId, 'vision-id', 'operator-2');

    assert.ok(result.fields_accepted.includes('style'), 'style should be accepted');
    assert.ok(result.fields_accepted.includes('color'), 'color should be accepted');
    assert.ok(result.fields_pending_review.includes('medium'), 'medium should be pending');
    assert.ok(result.fields_rejected.includes('subject'), 'subject should be rejected');
    assert.equal(result.auto_promoted, false, 'not auto-promoted when review fields exist');
  });

  it('all low-confidence → all rejected, no revision created', () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const visionStub = makeVisionStub(
      { style: 'impressionism', medium: 'oil_on_canvas' },
      { style: 0.30, medium: 0.25 }, // all < 0.60
    );
    const revisionStub = makeRevisionStub();
    const svc = new MetadataExtractorService(db, visionStub, revisionStub, silent);

    const result = svc.extractFromVision(masterId, 'vision-id', 'operator-3');

    assert.deepEqual(result.fields_accepted, []);
    assert.equal(result.auto_promoted, false);
    assert.equal(result.metadata_revision_id, undefined);
    assert.equal(revisionStub.calls.length, 0, 'no revision created when nothing accepted');
  });

  it('stores extraction record in metadata_extractions table', () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const visionStub = makeVisionStub(
      { style: 'abstract' },
      { style: 0.88 },
    );
    const svc = new MetadataExtractorService(db, visionStub, makeRevisionStub(), silent);
    const result = svc.extractFromVision(masterId, 'vision-id', 'operator-4');

    const row = db.prepare(`SELECT * FROM metadata_extractions WHERE extraction_id = ?`)
      .get(result.extraction_id);

    assert.ok(row, 'should have a stored extraction row');
    assert.equal(row.master_id, masterId);
    assert.equal(row.source_type, 'vision');
    const accepted = JSON.parse(row.fields_accepted);
    assert.ok(Array.isArray(accepted));
    assert.ok(accepted.includes('style'));
  });

  it('auto_promoted=false when review fields exist (even with accepted fields)', () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const visionStub = makeVisionStub(
      { style: 'landscape', medium: 'oil' },
      { style: 0.95, medium: 0.65 }, // style → accept, medium → review
    );
    const svc = new MetadataExtractorService(db, visionStub, makeRevisionStub(), silent);
    const result = svc.extractFromVision(masterId, 'v-id', 'op-5');

    assert.equal(result.auto_promoted, false);
  });

  it('auto_promoted=true updates master_assets.metadata_json', () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const visionStub = makeVisionStub(
      { style: 'impressionism' },
      { style: 0.91 }, // accept
    );
    const svc = new MetadataExtractorService(db, visionStub, makeRevisionStub(), silent);
    svc.extractFromVision(masterId, 'v-id', 'op-6');

    const master = db.prepare(`SELECT metadata_json FROM master_assets WHERE master_id = ?`).get(masterId);
    assert.ok(master.metadata_json, 'metadata_json should be set');
    const metadata = JSON.parse(master.metadata_json);
    assert.equal(metadata.style, 'impressionism');
  });

  it('result shape matches ExtractionResult interface', () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    const visionStub = makeVisionStub({ style: 'modern' }, { style: 0.82 });
    const svc = new MetadataExtractorService(db, visionStub, makeRevisionStub(), silent);
    const result = svc.extractFromVision(masterId, 'v-id', 'op-7');

    assert.ok('extraction_id' in result);
    assert.ok('master_id' in result);
    assert.ok(Array.isArray(result.fields_accepted));
    assert.ok(Array.isArray(result.fields_pending_review));
    assert.ok(Array.isArray(result.fields_rejected));
    assert.ok('auto_promoted' in result);
    assert.ok('created_at' in result);
    assert.equal(result.master_id, masterId);
  });
});

// ─── evaluateFields() (private) ───────────────────────────────────────────────

describe('MetadataExtractorService — evaluateFields() confidence gates', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  function makeService(metadata: Record<string, any>, scores: Record<string, number>) {
    const visionStub = makeVisionStub(metadata, scores);
    const revisionStub = makeRevisionStub();
    // Seed a master so extractFromVision can proceed
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    db.prepare(`INSERT OR IGNORE INTO people (person_id, full_name, created_at) VALUES ('op', 'Op', datetime('now'))`).run();
    db.prepare(`INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, asset_digest, is_certified, created_at, updated_at) VALUES (?, 'T', 'op', 'era1', 'captured', 'active_circulation', ?, ?, 0, datetime('now'), datetime('now'))`).run(masterId, 'a'.repeat(64), 'a'.repeat(64));
    return { svc: new MetadataExtractorService(db, visionStub, revisionStub, silent), masterId };
  }

  it('confidence >= 0.80 → field accepted', () => {
    const { svc, masterId } = makeService({ myField: 'value' }, { myField: 0.80 });
    const result = svc.extractFromVision(masterId, 'vid', 'op');
    assert.ok(result.fields_accepted.includes('myField'));
  });

  it('confidence 0.60-0.79 → field pending review', () => {
    const { svc, masterId } = makeService({ myField: 'value' }, { myField: 0.70 });
    const result = svc.extractFromVision(masterId, 'vid', 'op');
    assert.ok(result.fields_pending_review.includes('myField'));
  });

  it('confidence < 0.60 → field rejected', () => {
    const { svc, masterId } = makeService({ myField: 'value' }, { myField: 0.59 });
    const result = svc.extractFromVision(masterId, 'vid', 'op');
    assert.ok(result.fields_rejected.includes('myField'));
  });
});

// ─── getStats() ───────────────────────────────────────────────────────────────

describe('MetadataExtractorService — getStats() (TODO fixed)', () => {
  let db: any;

  beforeEach(() => {
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => {
    db.close();
  });

  function makeSvc() {
    return new MetadataExtractorService(db, {} as any, {} as any, silent);
  }

  it('empty table → all zeros and empty by_source', () => {
    const stats = makeSvc().getStats();
    assert.equal(stats.total_extractions, 0);
    assert.equal(stats.auto_promoted_count, 0);
    assert.equal(stats.avg_fields_accepted, 0);
    assert.equal(stats.avg_fields_pending_review, 0);
    assert.equal(stats.avg_fields_rejected, 0);
    assert.deepEqual(stats.by_source, {});
  });

  it('avg_fields_accepted reflects actual JSON array lengths (TODO fixed)', () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    // Two extractions: 4 accepted and 2 accepted → avg = 3
    seedExtractionRow(db, masterId, 'vision', 4, 0, 0);
    seedExtractionRow(db, masterId, 'vision', 2, 0, 0);

    const stats = makeSvc().getStats();
    assert.equal(stats.total_extractions, 2);
    assert.ok(Math.abs(stats.avg_fields_accepted - 3.0) < 0.01,
      `Expected avg_fields_accepted ~3.0, got ${stats.avg_fields_accepted}`);
    assert.equal(stats.avg_fields_pending_review, 0);
    assert.equal(stats.avg_fields_rejected, 0);
  });

  it('by_source counts by source_type', () => {
    const masterId = `m-${randomUUID().slice(0, 8)}`;
    seedMaster(db, masterId);

    seedExtractionRow(db, masterId, 'vision', 2, 0, 0);
    seedExtractionRow(db, masterId, 'vision', 1, 0, 0);
    seedExtractionRow(db, masterId, 'ocr', 3, 0, 0);

    const stats = makeSvc().getStats();
    assert.equal(stats.total_extractions, 3);
    assert.equal(stats.by_source['vision'], 2);
    assert.equal(stats.by_source['ocr'], 1);
  });
});
