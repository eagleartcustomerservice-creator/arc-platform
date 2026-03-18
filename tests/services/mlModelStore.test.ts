/**
 * MlModelStore Tests
 *
 * Covers: saveWeights, getActiveWeights, listVersions, getActiveVersions
 * Verifies cold-start safety (null return when no weights) and
 * partial unique index enforcement (only one active per module).
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { MlModelStore } from '../../dist-app/services/mlModelStore.js';

describe('MlModelStore', () => {
  let db: any;
  let store: MlModelStore;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    store = new MlModelStore(db);
  });

  it('getActiveWeights returns null when no weights exist (cold-start)', () => {
    const weights = store.getActiveWeights('defect_detection');
    assert.equal(weights, null);
  });

  it('saveWeights inserts a row with is_active = 1', () => {
    const weightsJson = JSON.stringify({ model: 'naive_bayes', version: 1 });
    store.saveWeights('defect_detection', 'ml-v1', weightsJson, 150, 0.82, 'f1_score');

    const row: any = db.prepare(
      `SELECT * FROM ml_model_weights WHERE module = 'defect_detection' AND is_active = 1`
    ).get();

    assert.ok(row);
    assert.equal(row.module, 'defect_detection');
    assert.equal(row.model_version, 'ml-v1');
    assert.equal(row.training_rows, 150);
    assert.equal(row.accuracy_metric, 0.82);
    assert.equal(row.metric_name, 'f1_score');
    assert.equal(row.is_active, 1);
  });

  it('getActiveWeights returns saved weights_json', () => {
    const weights = store.getActiveWeights('defect_detection');
    assert.notEqual(weights, null);
    const parsed = JSON.parse(weights!);
    assert.equal(parsed.model, 'naive_bayes');
  });

  it('second saveWeights deactivates old, inserts new active row', () => {
    const newWeightsJson = JSON.stringify({ model: 'naive_bayes', version: 2 });
    store.saveWeights('defect_detection', 'ml-v2', newWeightsJson, 300, 0.91, 'f1_score');

    // Old row should now be inactive
    const inactive: any[] = db.prepare(
      `SELECT * FROM ml_model_weights WHERE module = 'defect_detection' AND is_active = 0`
    ).all();
    assert.ok(inactive.length >= 1);
    assert.equal(inactive[0].model_version, 'ml-v1');

    // New row should be active
    const active: any = db.prepare(
      `SELECT * FROM ml_model_weights WHERE module = 'defect_detection' AND is_active = 1`
    ).get();
    assert.equal(active.model_version, 'ml-v2');
    assert.equal(active.training_rows, 300);
  });

  it('getActiveWeights returns new weights after second save', () => {
    const weights = store.getActiveWeights('defect_detection');
    const parsed = JSON.parse(weights!);
    assert.equal(parsed.version, 2);
  });

  it('listVersions returns all rows for a module', () => {
    const versions = store.listVersions('defect_detection');
    assert.ok(Array.isArray(versions));
    assert.ok(versions.length >= 2);
    // Both versions should be present
    const versionNames = versions.map((v) => v.model_version);
    assert.ok(versionNames.includes('ml-v1'));
    assert.ok(versionNames.includes('ml-v2'));
    // Each should have the correct module
    for (const v of versions) {
      assert.equal(v.module, 'defect_detection');
    }
  });

  it('listVersions without module returns all modules', () => {
    // Save weights for a different module
    store.saveWeights('turnaround_prediction', 'ml-v1', JSON.stringify({ model: 'rfr' }), 120, 2.5, 'mae_hours');
    const all = store.listVersions();
    assert.ok(all.length >= 3); // 2 defect + 1 turnaround
    const modules = [...new Set(all.map((v) => v.module))];
    assert.ok(modules.includes('defect_detection'));
    assert.ok(modules.includes('turnaround_prediction'));
  });

  it('getActiveVersions returns only active rows, one per module', () => {
    const active = store.getActiveVersions();
    assert.ok(Array.isArray(active));
    // Each module should appear at most once
    const modules = active.map((v) => v.module);
    const uniqueModules = [...new Set(modules)];
    assert.equal(modules.length, uniqueModules.length);
    // is_active should be 1 for all
    for (const v of active) {
      assert.equal(v.is_active, 1);
    }
  });

  it('UNIQUE partial index prevents two active rows for same module', () => {
    // Try to insert a second active row for defect_detection directly (bypassing saveWeights)
    assert.throws(() => {
      db.prepare(
        `INSERT INTO ml_model_weights
           (weight_id, module, model_version, weights_json, training_rows, is_active)
         VALUES ('conflict-id', 'defect_detection', 'ml-v3', '{}', 10, 1)`
      ).run();
    }); // Should throw SQLITE_CONSTRAINT_UNIQUE
  });

  it('CHECK constraint rejects non-JSON weights_json', () => {
    assert.throws(() => {
      db.prepare(
        `INSERT INTO ml_model_weights
           (weight_id, module, model_version, weights_json, training_rows, is_active)
         VALUES ('bad-json-id', 'preflight_risk', 'ml-v1', 'NOT VALID JSON', 5, 0)`
      ).run();
    }); // Should throw SQLITE_CONSTRAINT_CHECK
  });

  it('CHECK constraint rejects invalid module name', () => {
    assert.throws(() => {
      db.prepare(
        `INSERT INTO ml_model_weights
           (weight_id, module, model_version, weights_json, training_rows, is_active)
         VALUES ('bad-module-id', 'invalid_module', 'ml-v1', '{}', 5, 0)`
      ).run();
    }); // Should throw SQLITE_CONSTRAINT_CHECK
  });

  it('saveWeights with notes stores the notes field', () => {
    store.saveWeights(
      'preflight_risk', 'ml-v1',
      JSON.stringify({ model: 'rfc' }),
      250, 0.87, 'accuracy',
      'Trained on Q1 data',
    );
    const row: any = db.prepare(
      `SELECT notes FROM ml_model_weights
       WHERE module = 'preflight_risk' AND is_active = 1`
    ).get();
    assert.equal(row.notes, 'Trained on Q1 data');
  });

  it('saveWeights with null metric stores null', () => {
    store.saveWeights('recommendation_engine', 'ml-v1', JSON.stringify({ type: 'cosine' }), 75, null, null);
    const row: any = db.prepare(
      `SELECT accuracy_metric, metric_name FROM ml_model_weights
       WHERE module = 'recommendation_engine' AND is_active = 1`
    ).get();
    assert.equal(row.accuracy_metric, null);
    assert.equal(row.metric_name, null);
  });
});
