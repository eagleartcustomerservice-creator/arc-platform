import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import DefectDetectionService from '../../dist-app/services/defectDetection.js';

describe('DefectDetectionService', () => {
  let db: any;
  let service: DefectDetectionService;
  const QC_ID_CODES = 'dd-qc-codes';
  const QC_ID_NOTES = 'dd-qc-notes';
  const QC_ID_OTHER = 'dd-qc-other';
  const QUEUE_ID_1 = 'dd-queue-1';
  const QUEUE_ID_2 = 'dd-queue-2';
  const QUEUE_ID_3 = 'dd-queue-3';
  const ORDER_ID_1 = 'dd-order-1';
  const ORDER_ID_2 = 'dd-order-2';
  const ORDER_ID_3 = 'dd-order-3';

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new DefectDetectionService(db, console);

    const now = new Date().toISOString();

    // Seed FK dependencies
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES ('inspector-dd', 'lab_technician', 'QC Inspector', 'qc@test.com', ?, ?)`).run(now, now);

    // Each QC report needs its own queue item (queue_id is UNIQUE on print_qc_reports)
    for (const [orderId, queueId] of [[ORDER_ID_1, QUEUE_ID_1], [ORDER_ID_2, QUEUE_ID_2], [ORDER_ID_3, QUEUE_ID_3]] as const) {
      db.prepare(`INSERT OR IGNORE INTO print_orders
        (order_id, master_id, token_id, requester_person_id, print_size, paper_type,
         status, created_at, updated_at)
        VALUES (?, NULL, NULL, 'inspector-dd', '16x20', 'M1', 'print_job_issued', ?, ?)`
      ).run(orderId, now, now);

      db.prepare(`INSERT OR IGNORE INTO print_queue
        (queue_id, order_id, state, created_at, updated_at)
        VALUES (?, ?, 'print_job_issued', ?, ?)`
      ).run(queueId, orderId, now, now);
    }

    // QC report with structured defect codes
    db.prepare(`INSERT OR IGNORE INTO print_qc_reports
      (qc_id, queue_id, order_id, inspector_person_id, passed, defect_codes, notes, created_at)
      VALUES (?, ?, ?, 'inspector-dd', 0, ?, 'Visible banding on left side', ?)`
    ).run(QC_ID_CODES, QUEUE_ID_1, ORDER_ID_1, JSON.stringify(['BAND']), now);

    // QC report with keyword notes only (no codes)
    db.prepare(`INSERT OR IGNORE INTO print_qc_reports
      (qc_id, queue_id, order_id, inspector_person_id, passed, defect_codes, notes, created_at)
      VALUES (?, ?, ?, 'inspector-dd', 0, NULL, 'Color shift across gradient area, gamut issue', ?)`
    ).run(QC_ID_NOTES, QUEUE_ID_2, ORDER_ID_2, now);

    // QC report with no useful info (should classify as 'other')
    db.prepare(`INSERT OR IGNORE INTO print_qc_reports
      (qc_id, queue_id, order_id, inspector_person_id, passed, defect_codes, notes, created_at)
      VALUES (?, ?, ?, 'inspector-dd', 0, NULL, 'General quality issue', ?)`
    ).run(QC_ID_OTHER, QUEUE_ID_3, ORDER_ID_3, now);
  });

  it('should classify defect from structured defect codes', () => {
    const result = service.classifyDefect(QC_ID_CODES);

    assert.ok(result.classification_id);
    assert.equal(result.qc_id, QC_ID_CODES);
    assert.equal(result.queue_id, QUEUE_ID_1);
    assert.equal(result.order_id, ORDER_ID_1);
    assert.equal(result.defect_category, 'banding');
    assert.equal(result.confidence, 0.85); // High confidence from codes
    assert.ok(result.root_cause);
    assert.ok(result.corrective_action);
    assert.equal(result.model_version, 'rules-v1');
    assert.ok(result.processing_ms >= 0);
  });

  it('should classify defect from keyword analysis in notes', () => {
    const result = service.classifyDefect(QC_ID_NOTES);

    assert.equal(result.defect_category, 'color_shift');
    assert.equal(result.confidence, 0.65); // Moderate confidence from keywords
    assert.ok(result.root_cause);
    assert.ok(result.corrective_action);
  });

  it('should classify unknown defects as other', () => {
    const result = service.classifyDefect(QC_ID_OTHER);

    assert.equal(result.defect_category, 'other');
    assert.equal(result.confidence, 0.5); // Low confidence
  });

  it('should throw for non-existent QC report', () => {
    assert.throws(() => service.classifyDefect('nonexistent'), /not found/);
  });

  it('should persist classification to database', () => {
    service.classifyDefect(QC_ID_CODES);
    const retrieved = service.getClassification(QC_ID_CODES);
    assert.notEqual(retrieved, null);
    assert.equal(retrieved!.qc_id, QC_ID_CODES);
    assert.equal(retrieved!.defect_category, 'banding');
  });

  it('should write to ml_recommendations table', () => {
    service.classifyDefect(QC_ID_CODES);
    const rec: any = db.prepare(`
      SELECT * FROM ml_recommendations
      WHERE module = 'defect_detection' AND entity_id = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(QUEUE_ID_1);

    assert.ok(rec);
    assert.equal(rec.module, 'defect_detection');
    const data = JSON.parse(rec.recommendation);
    assert.equal(data.defect_category, 'banding');
    assert.ok(data.corrective_action);
  });

  it('should return defect trends', () => {
    service.classifyDefect(QC_ID_CODES);
    const trend = service.getTrend('banding', 30);
    assert.ok(Array.isArray(trend));
  });

  it('should return aggregate statistics', () => {
    service.classifyDefect(QC_ID_CODES);
    service.classifyDefect(QC_ID_NOTES);
    const stats = service.getStats(30);
    assert.ok(stats.total_defects > 0);
    assert.ok(typeof stats.by_category === 'object');
    assert.ok(typeof stats.by_severity === 'object');
    assert.ok(typeof stats.by_root_cause === 'object');
    assert.ok(Array.isArray(stats.top_corrective_actions));
    assert.equal(typeof stats.avg_confidence, 'number');
  });

  it('should assign correct severity by category', () => {
    // Banding = moderate severity
    const banding = service.classifyDefect(QC_ID_CODES);
    assert.equal(banding.severity, 'moderate');
  });
});
