/**
 * Node Health Monitor — Tests
 *
 *  1.  health score near 100 for perfect metrics
 *  2.  health score degrades with poor pass rate
 *  3.  threshold: below warn → ok
 *  4.  threshold: between warn and critical → warning
 *  5.  threshold: above critical → critical
 *  6.  seed data: 8 default thresholds exist
 *  7.  health history stores and retrieves snapshots
 *  8.  health score 0 for worst-case metrics
 *
 * 8 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { NodeHealthMonitor } from '../../dist-app/src/services/nodeHealthMonitor.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let monitor: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  monitor = new NodeHealthMonitor(db, silent);
});

after(() => { db?.close(); });

describe('NodeHealthMonitor', () => {
  it('1. health score near 100 for perfect metrics', () => {
    const score = monitor.computeHealthScore({
      passRate: 1.0, avgDeltaE: 0, pressStability: 100, envStability: 100,
    });
    assert.ok(score >= 95, `Expected >=95, got ${score}`);
  });

  it('2. health score degrades with poor pass rate', () => {
    const good = monitor.computeHealthScore({
      passRate: 1.0, avgDeltaE: 0, pressStability: 100, envStability: 100,
    });
    const bad = monitor.computeHealthScore({
      passRate: 0.3, avgDeltaE: 0, pressStability: 100, envStability: 100,
    });
    assert.ok(bad < good, `Bad score ${bad} should be < good score ${good}`);
  });

  it('3. threshold: below warn -> ok', () => {
    const alert = monitor.checkThresholds('sub_dev_f9470', 'press_temp_drift', 1.0);
    assert.ok(alert);
    assert.equal(alert.level, 'ok');
  });

  it('4. threshold: between warn and critical -> warning', () => {
    const alert = monitor.checkThresholds('sub_dev_f9470', 'press_temp_drift', 4.0);
    assert.ok(alert);
    assert.equal(alert.level, 'warning');
  });

  it('5. threshold: above critical -> critical', () => {
    const alert = monitor.checkThresholds('sub_dev_f9470', 'press_temp_drift', 6.0);
    assert.ok(alert);
    assert.equal(alert.level, 'critical');
  });

  it('6. seed data: 8 default thresholds exist', () => {
    const count = db.prepare('SELECT COUNT(*) as c FROM efos_node_health_thresholds').get().c;
    assert.equal(count, 8);
  });

  it('7. health history stores and retrieves snapshots', () => {
    monitor.evaluateNodeHealth('sub_dev_f9470');
    const history = monitor.getHealthHistory('sub_dev_f9470');
    assert.ok(history.length >= 1);
    assert.ok(history[0].health_score >= 0);
  });

  it('8. health score 0 for worst-case metrics', () => {
    const score = monitor.computeHealthScore({
      passRate: 0, avgDeltaE: 10, pressStability: 0, envStability: 0,
    });
    assert.equal(score, 0);
  });
});
