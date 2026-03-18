import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';

import { migrate } from '../../dist-app/db/migrate.js';
import { MetadataRevisionService } from '../../dist-app/services/metadataRevision.js';

describe('MetadataRevisionService', () => {
  let db: any;
  let service: any;

  before(() => {
    db = migrate();

    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES ('meta-master-1', 'Metadata Test Art', 'artist1', 'era1',
               'captured', 'active_circulation', ?, 'master_capture', ?, ?)`
    ).run('d'.repeat(64), now, now);

    service = new MetadataRevisionService(db);
  });

  it('should create a draft revision and retrieve it', () => {
    const metadata = { style: 'impressionism', medium: 'oil on canvas' };
    const revisionId = service.createRevision('meta-master-1', metadata, {
      source: 'human',
      status: 'draft',
    });

    assert.ok(revisionId, 'revisionId should be returned');

    const latest = service.getLatestRevision('meta-master-1');
    assert.ok(latest, 'latest revision should exist');

    const parsed = typeof latest.metadata_json === 'string'
      ? JSON.parse(latest.metadata_json)
      : latest.metadata_json;
    assert.deepStrictEqual(parsed, metadata);
    assert.equal(latest.source, 'human');
    assert.equal(latest.status, 'draft');
  });

  it('should certify a revision', () => {
    // Only include fields that exist as columns on master_assets (title does exist)
    const metadata = { title: 'Certified Baroque Artwork' };
    const revisionId = service.createRevision('meta-master-1', metadata, {
      source: 'human',
      status: 'pending_review',
    });

    service.certifyRevision(revisionId, 'curator1');

    const certified = service.getCertifiedMetadata('meta-master-1');
    assert.ok(certified, 'certified revision should exist');
    assert.equal(certified.status, 'certified');
    assert.equal(certified.certified_by, 'curator1');
  });

  it('should reject a revision with reason', () => {
    const metadata = { style: 'cubism', medium: 'watercolor' };
    const revisionId = service.createRevision('meta-master-1', metadata, {
      source: 'human',
      status: 'pending_review',
    });

    const reason = 'Incorrect style classification';
    service.rejectRevision(revisionId, reason);

    const latest = service.getLatestRevision('meta-master-1');
    assert.ok(latest, 'latest revision should exist');
    assert.equal(latest.status, 'rejected');
    assert.ok(
      latest.rejection_reason && latest.rejection_reason.includes(reason),
      'rejection_reason should contain the provided reason'
    );
  });

  it('should track revision history', () => {
    const metadataA = { style: 'abstract', medium: 'acrylic' };
    const metadataB = { style: 'surrealism', medium: 'mixed media' };
    const metadataC = { style: 'minimalism', medium: 'ink' };

    service.createRevision('meta-master-1', metadataA, { source: 'human' });
    service.createRevision('meta-master-1', metadataB, { source: 'human' });
    service.createRevision('meta-master-1', metadataC, { source: 'human' });

    const history = service.getRevisionHistory('meta-master-1');
    assert.ok(Array.isArray(history), 'history should be an array');
    assert.ok(history.length >= 3, 'history should contain at least 3 revisions');

    const topThree = history.slice(0, 3);
    const numbers = topThree.map((r: any) => r.revision_number);
    assert.ok(
      numbers[0] > numbers[1] && numbers[1] > numbers[2],
      `revision_numbers should be descending, got ${numbers}`
    );
  });

  it('should return confidence summary', () => {
    const metadata = { style: 'pop art', medium: 'screen print', subject: 'portrait' };
    const confidenceScores = { style: 0.95, medium: 0.82, subject: 0.6 };

    const revisionId = service.createRevision('meta-master-1', metadata, {
      source: 'ai_vision',
      confidenceScores,
    });

    const summary = service.getConfidenceSummary(revisionId);
    assert.ok(summary, 'confidence summary should exist');
    assert.equal(summary.high, 1, 'should have 1 high confidence score (>0.9)');
    assert.equal(summary.medium, 1, 'should have 1 medium confidence score (0.7-0.9)');
    assert.equal(summary.low, 1, 'should have 1 low confidence score (<0.7)');
    assert.ok(summary.average > 0, 'average should be greater than 0');
  });

  // ── Confidence Gate Tests ──────────────────────────────────────────────────

  it('createAIMetadata: high-confidence fields → pending_review', () => {
    const masterId = 'meta-master-gate-high';
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES (?, 'Gate Test High', 'artist1', 'era1', 'captured',
               'active_circulation', ?, 'master_capture', ?, ?)`
    ).run(masterId, 'e'.repeat(64), now, now);

    const revisionId = service.createAIMetadata(
      masterId,
      { style: 'baroque', medium: 'oil on canvas', subject: 'landscape' },
      {
        source: 'ai_vision',
        confidenceScores: { style: 0.92, medium: 0.88, subject: 0.85 }, // all ≥ 0.80
      },
    );

    const rev = service.getLatestRevision(masterId);
    assert.equal(rev.status, 'pending_review', 'All high-confidence fields → pending_review');
    assert.equal(rev.revision_id, revisionId);
  });

  it('createAIMetadata: any field below 0.60 → draft (confidence gate blocks)', () => {
    const masterId = 'meta-master-gate-blocked';
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES (?, 'Gate Test Blocked', 'artist1', 'era1', 'captured',
               'active_circulation', ?, 'master_capture', ?, ?)`
    ).run(masterId, 'f'.repeat(64), now, now);

    service.createAIMetadata(
      masterId,
      { style: 'unknown', medium: 'oil', subject: 'figure' },
      {
        source: 'ai_vision',
        confidenceScores: { style: 0.40, medium: 0.85, subject: 0.78 }, // style < 0.60
      },
    );

    const rev = service.getLatestRevision(masterId);
    assert.equal(rev.status, 'draft', 'Field below 0.60 should be blocked → draft');
  });

  it('createAIMetadata: mixed 60-79% confidence → pending_review', () => {
    const masterId = 'meta-master-gate-mixed';
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES (?, 'Gate Test Mixed', 'artist1', 'era1', 'captured',
               'active_circulation', ?, 'master_capture', ?, ?)`
    ).run(masterId, 'a'.repeat(64), now, now);

    service.createAIMetadata(
      masterId,
      { style: 'impressionism', medium: 'watercolor' },
      {
        source: 'ai_ocr',
        confidenceScores: { style: 0.72, medium: 0.65 }, // both ≥ 0.60 but < 0.80
      },
    );

    const rev = service.getLatestRevision(masterId);
    assert.equal(rev.status, 'pending_review', 'Mixed 60-79% confidence → pending_review for human review');
  });

  it('createAIMetadata: no confidence scores → pending_review (default)', () => {
    const masterId = 'meta-master-gate-noscore';
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES (?, 'Gate Test No Score', 'artist1', 'era1', 'captured',
               'active_circulation', ?, 'master_capture', ?, ?)`
    ).run(masterId, 'b'.repeat(64), now, now);

    service.createAIMetadata(
      masterId,
      { style: 'abstract', medium: 'acrylic' },
      { source: 'ai_vision' }, // no confidenceScores
    );

    const rev = service.getLatestRevision(masterId);
    assert.equal(rev.status, 'pending_review', 'No confidence scores → default pending_review');
  });

  it('createAIMetadata: certified metadata exists → always draft regardless of confidence', () => {
    const masterId = 'meta-master-gate-certified';
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES (?, 'Gate Test Certified', 'artist1', 'era1', 'captured',
               'active_circulation', ?, 'master_capture', ?, ?)`
    ).run(masterId, 'c'.repeat(64), now, now);

    // First create and certify a human revision (use title — valid master_assets column)
    const humanRevId = service.createRevision(masterId, { title: 'Certified Title' }, {
      source: 'human',
      status: 'pending_review',
    });
    service.certifyRevision(humanRevId, 'curator-gate-test');

    // Now AI tries to create with high confidence — should still be draft
    service.createAIMetadata(
      masterId,
      { title: 'AI Suggested Title' },
      {
        source: 'ai_vision',
        confidenceScores: { title: 0.99 }, // extremely high — doesn't matter
      },
    );

    const rev = service.getLatestRevision(masterId);
    assert.equal(rev.status, 'draft', 'Certified metadata exists → AI always creates draft');
  });

  it('evaluateConfidenceStatus: edge cases (empty scores, boundary values)', () => {
    // Empty scores object
    const r1 = service.evaluateConfidenceStatus({});
    assert.equal(r1.status, 'pending_review');
    assert.deepEqual(r1.blocked_fields, []);

    // Exactly at BLOCK_CONFIDENCE (0.60) — should NOT block
    const r2 = service.evaluateConfidenceStatus({ title: 0.60, style: 0.80 });
    assert.equal(r2.status, 'pending_review');
    assert.deepEqual(r2.blocked_fields, []);

    // Just below BLOCK_CONFIDENCE (0.599) — should block
    const r3 = service.evaluateConfidenceStatus({ title: 0.599, style: 0.90 });
    assert.equal(r3.status, 'draft');
    assert.ok(r3.blocked_fields.includes('title'));

    // Undefined scores
    const r4 = service.evaluateConfidenceStatus(undefined);
    assert.equal(r4.status, 'pending_review');
  });
});
