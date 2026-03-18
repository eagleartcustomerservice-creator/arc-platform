import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import TurnaroundPredictionService from '../../dist-app/services/turnaroundPrediction.js';

describe('TurnaroundPredictionService', () => {
  let db: any;
  let service: TurnaroundPredictionService;
  const QUEUE_ID = 'tat-queue-1';
  const ORDER_ID = 'tat-order-1';

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    service = new TurnaroundPredictionService(db, console);

    const now = new Date().toISOString();

    // Seed FK dependencies
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, email, created_at, updated_at)
      VALUES ('artist-tat', 'artist', 'TAT Artist', 'tat@test.com', ?, ?)`).run(now, now);

    db.prepare(`INSERT OR IGNORE INTO print_orders
      (order_id, master_id, token_id, requester_person_id, print_size, paper_type,
       partner_id, status, created_at, updated_at)
      VALUES (?, NULL, NULL, 'artist-tat', '16x20', 'M1', 'partner-1', 'print_job_issued', ?, ?)`
    ).run(ORDER_ID, now, now);

    db.prepare(`INSERT OR IGNORE INTO print_queue
      (queue_id, order_id, state, created_at, updated_at)
      VALUES (?, ?, 'print_job_issued', ?, ?)`
    ).run(QUEUE_ID, ORDER_ID, now, now);
  });

  it('should predict turnaround time for a queue item', () => {
    const result = service.predict(QUEUE_ID);

    assert.ok(result.prediction_id);
    assert.equal(result.queue_id, QUEUE_ID);
    assert.equal(result.order_id, ORDER_ID);
    assert.ok(result.predicted_hours > 0, 'Predicted hours should be > 0');
    assert.equal(result.model_version, 'rules-v1');
    assert.ok(result.processing_ms >= 0);
    assert.ok(typeof result.features_used === 'object');
    assert.equal(result.features_used.current_state, 'print_job_issued');
  });

  it('should produce reasonable prediction range', () => {
    const result = service.predict(QUEUE_ID);
    // For a job in 'claimed' state, we expect remaining stages to sum to at least several hours
    assert.ok(result.predicted_hours >= 1, 'Should predict at least 1 hour');
    assert.ok(result.predicted_hours < 200, 'Should predict less than 200 hours');
  });

  it('should persist prediction to database', () => {
    service.predict(QUEUE_ID);
    const retrieved = service.getPrediction(QUEUE_ID);
    assert.notEqual(retrieved, null);
    assert.equal(retrieved!.queue_id, QUEUE_ID);
    assert.ok(retrieved!.predicted_hours > 0);
    assert.ok(typeof retrieved!.features_used === 'object');
  });

  it('should return null for non-existent queue item prediction', () => {
    const result = service.getPrediction('nonexistent');
    assert.equal(result, null);
  });

  it('should throw for non-existent queue item on predict', () => {
    assert.throws(() => service.predict('nonexistent'), /not found/);
  });

  it('should record actual completion time', () => {
    service.predict(QUEUE_ID);
    service.recordActual(QUEUE_ID, 48.5);

    const row: any = db.prepare(`
      SELECT actual_hours, prediction_error, completed_at
      FROM turnaround_predictions
      WHERE queue_id = ? ORDER BY created_at DESC LIMIT 1
    `).get(QUEUE_ID);

    assert.equal(row.actual_hours, 48.5);
    assert.ok(row.prediction_error >= 0, 'Prediction error should be >= 0');
    assert.ok(row.completed_at, 'Should have completed_at timestamp');
  });

  it('should write to ml_recommendations table', () => {
    service.predict(QUEUE_ID);
    const rec: any = db.prepare(`
      SELECT * FROM ml_recommendations
      WHERE module = 'turnaround_prediction' AND entity_id = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(QUEUE_ID);

    assert.ok(rec);
    assert.equal(rec.module, 'turnaround_prediction');
    const data = JSON.parse(rec.recommendation);
    assert.ok(data.predicted_hours > 0);
  });

  it('should return model accuracy stats', () => {
    service.predict(QUEUE_ID);
    service.recordActual(QUEUE_ID, 50);

    const accuracy = service.getAccuracy();
    assert.ok(accuracy.total_predictions > 0);
    assert.ok(accuracy.completed > 0);
    assert.equal(typeof accuracy.avg_error_hours, 'number');
    assert.ok(Array.isArray(accuracy.model_versions));
  });

  it('should include features in prediction', () => {
    const result = service.predict(QUEUE_ID);
    assert.ok(result.features_used.current_state);
    assert.ok('queue_depth' in result.features_used);
    assert.ok('print_area_sqin' in result.features_used);
  });
});
