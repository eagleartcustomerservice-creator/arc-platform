/**
 * MlFeatureExtractor Tests
 *
 * Covers: extractPreflightFeatures, extractDefectFeatures,
 *         extractTurnaroundFeatures, extractInteractionMatrix,
 *         extractDefectTrainingData, extractTurnaroundTrainingData
 *
 * All methods must return safe defaults (zeros/empty) on empty DB.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { MlFeatureExtractor } from '../../dist-app/services/mlFeatureExtractor.js';

describe('MlFeatureExtractor', () => {
  let db: any;
  let extractor: MlFeatureExtractor;
  const now = new Date().toISOString();

  const QUEUE_ID = 'fe-queue-1';
  const ORDER_ID = 'fe-order-1';
  const QC_ID = 'fe-qc-1';
  const PERSON_ID = 'fe-person-1';
  const MASTER_ID = 'fe-master-1';

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    extractor = new MlFeatureExtractor(db);

    // Seed minimal data
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'collector', 'FE User', ?, ?)`,
    ).run(PERSON_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'FE Master', 'era-1', 'mastered', 'active_circulation',
               'fp-fe-1', ?, ?)`,
    ).run(MASTER_ID, PERSON_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO print_orders
         (order_id, master_id, token_id, requester_person_id,
          print_size, paper_type, partner_id, status, created_at, updated_at)
       VALUES (?, ?, NULL, ?, '16x20', 'fine_art_matte', 'partner-fe', 'print_job_issued', ?, ?)`,
    ).run(ORDER_ID, MASTER_ID, PERSON_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO print_queue
         (queue_id, order_id, state, created_at, updated_at)
       VALUES (?, ?, 'print_job_issued', ?, ?)`,
    ).run(QUEUE_ID, ORDER_ID, now, now);

    // Seed QC report (failed) — inspector_person_id is NOT NULL required
    db.prepare(
      `INSERT OR IGNORE INTO print_qc_reports
         (qc_id, queue_id, order_id, inspector_person_id, passed, defect_codes, notes, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
    ).run(
      QC_ID, QUEUE_ID, ORDER_ID, PERSON_ID,
      JSON.stringify(['BAND', 'NOZZLE']),
      'Visible banding streak across print',
      now,
    );

    // Seed user interactions
    db.prepare(
      `INSERT OR IGNORE INTO user_interactions
         (interaction_id, person_id, master_id, interaction_type, weight, created_at)
       VALUES ('fe-int-1', ?, ?, 'view', 1.0, ?)`,
    ).run(PERSON_ID, MASTER_ID, now);

    db.prepare(
      `INSERT OR IGNORE INTO user_interactions
         (interaction_id, person_id, master_id, interaction_type, weight, created_at)
       VALUES ('fe-int-2', ?, ?, 'favorite', 2.0, ?)`,
    ).run(PERSON_ID, MASTER_ID, now);
  });

  // ─── extractPreflightFeatures ────────────────────────────────────────────

  it('extractPreflightFeatures returns a numeric array of length 7', () => {
    const features = extractor.extractPreflightFeatures(QUEUE_ID);
    assert.ok(Array.isArray(features));
    assert.equal(features.length, 7);
    for (const v of features) {
      assert.equal(typeof v, 'number');
      assert.ok(!isNaN(v));
    }
  });

  it('extractPreflightFeatures returns zeros for unknown queue_id', () => {
    const features = extractor.extractPreflightFeatures('nonexistent-queue');
    assert.equal(features.length, 7);
    assert.deepEqual(features, [0, 0, 0, 0, 0, 0, 0]);
  });

  it('extractPreflightFeatures all values clamped 0-1', () => {
    const features = extractor.extractPreflightFeatures(QUEUE_ID);
    for (const v of features) {
      assert.ok(v >= 0 && v <= 1, `Feature ${v} out of [0,1] range`);
    }
  });

  it('extractPreflightFeatures missing vision_analysis defaults to neutral values', () => {
    // No vision_analysis seeded — sharpness defaults to 0.5, dynamic_range to 0.5
    const features = extractor.extractPreflightFeatures(QUEUE_ID);
    assert.equal(features[1], 0.5); // sharpness
    assert.equal(features[3], 0.5); // dynamic_range
  });

  // ─── extractDefectFeatures ───────────────────────────────────────────────

  it('extractDefectFeatures returns a numeric array of correct length', () => {
    const vocab = MlFeatureExtractor.DEFECT_VOCAB;
    const features = extractor.extractDefectFeatures(QC_ID);
    assert.ok(Array.isArray(features));
    assert.equal(features.length, vocab.length);
  });

  it('extractDefectFeatures sets 1 for matching vocab terms', () => {
    const features = extractor.extractDefectFeatures(QC_ID);
    const vocab = MlFeatureExtractor.DEFECT_VOCAB;
    // 'banding' should match (defect_codes: BAND; notes: 'banding')
    const bandingIdx = vocab.indexOf('banding');
    assert.equal(features[bandingIdx], 1);
    // 'streak' should match (notes: 'streak')
    const streakIdx = vocab.indexOf('streak');
    assert.equal(features[streakIdx], 1);
  });

  it('extractDefectFeatures returns zeros for unknown qc_id', () => {
    const vocab = MlFeatureExtractor.DEFECT_VOCAB;
    const features = extractor.extractDefectFeatures('nonexistent-qc');
    assert.equal(features.length, vocab.length);
    assert.ok(features.every((v) => v === 0));
  });

  // ─── extractTurnaroundFeatures ───────────────────────────────────────────

  it('extractTurnaroundFeatures returns array of length 3 + PAPER_TYPES.length', () => {
    const paperTypes = MlFeatureExtractor.PAPER_TYPES;
    const features = extractor.extractTurnaroundFeatures(QUEUE_ID);
    assert.equal(features.length, 3 + paperTypes.length);
  });

  it('extractTurnaroundFeatures one-hot encodes paper type correctly', () => {
    const paperTypes = MlFeatureExtractor.PAPER_TYPES;
    const features = extractor.extractTurnaroundFeatures(QUEUE_ID);
    // paper_type = 'fine_art_matte' → index 0 in PAPER_TYPES
    const matteIdx = paperTypes.indexOf('fine_art_matte');
    assert.ok(matteIdx >= 0, 'fine_art_matte should be in PAPER_TYPES');
    assert.equal(features[3 + matteIdx], 1);
    // Only one paper type should be set to 1
    const oneHot = features.slice(3);
    assert.equal(oneHot.filter((v) => v === 1).length, 1);
  });

  it('extractTurnaroundFeatures returns zeros for unknown queue_id', () => {
    const paperTypes = MlFeatureExtractor.PAPER_TYPES;
    const features = extractor.extractTurnaroundFeatures('nonexistent-queue');
    assert.equal(features.length, 3 + paperTypes.length);
    assert.ok(features.every((v) => v === 0));
  });

  it('extractTurnaroundFeatures all values are numbers', () => {
    const features = extractor.extractTurnaroundFeatures(QUEUE_ID);
    for (const v of features) {
      assert.equal(typeof v, 'number');
      assert.ok(!isNaN(v));
    }
  });

  // ─── extractInteractionMatrix ─────────────────────────────────────────────

  it('extractInteractionMatrix returns interaction triples from seeded data', () => {
    const triples = extractor.extractInteractionMatrix(180);
    assert.ok(Array.isArray(triples));
    assert.ok(triples.length >= 1);

    const triple = triples.find((t) => t.personId === PERSON_ID && t.masterId === MASTER_ID);
    assert.ok(triple, 'Should find seeded triple');
    // weight should be sum of view(1.0) + favorite(2.0) = 3.0
    assert.equal(triple!.weight, 3.0);
  });

  it('extractInteractionMatrix returns empty array for old daysBack', () => {
    // Use 0 days back — no interactions in the future
    const triples = extractor.extractInteractionMatrix(0);
    assert.ok(Array.isArray(triples));
    // Should be empty or very close to empty
    assert.equal(triples.length, 0);
  });

  // ─── Batch training data extraction ───────────────────────────────────────

  it('extractDefectTrainingData returns empty array on empty defect_classifications', () => {
    const data = extractor.extractDefectTrainingData();
    assert.ok(Array.isArray(data));
    // No classifications seeded — should be empty
    assert.equal(data.length, 0);
  });

  it('extractTurnaroundTrainingData returns empty array when no actual_hours', () => {
    const data = extractor.extractTurnaroundTrainingData();
    assert.ok(Array.isArray(data));
    // No turnaround_predictions with actual_hours seeded
    assert.equal(data.length, 0);
  });

  // ─── Static properties ────────────────────────────────────────────────────

  it('DEFECT_VOCAB static property returns non-empty array', () => {
    const vocab = MlFeatureExtractor.DEFECT_VOCAB;
    assert.ok(Array.isArray(vocab));
    assert.ok(vocab.length > 0);
    assert.ok(vocab.includes('banding'));
  });

  it('PAPER_TYPES static property returns expected types', () => {
    const types = MlFeatureExtractor.PAPER_TYPES;
    assert.ok(types.includes('fine_art_matte'));
    assert.ok(types.includes('canvas'));
    assert.ok(types.includes('other'));
  });

  it('QUEUE_STATES static property returns ordered states', () => {
    const states = MlFeatureExtractor.QUEUE_STATES;
    assert.ok(states.includes('print_job_issued'));
    assert.ok(states.includes('shipped'));
    assert.ok(states.indexOf('print_job_issued') < states.indexOf('shipped'));
  });
});
