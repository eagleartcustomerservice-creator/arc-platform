import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { DerivativeAdmissionControl } from '../../dist-app/services/derivativeAdmissionControl.js';

describe('DerivativeAdmissionControl', () => {
  let db: any;
  let ctrl: DerivativeAdmissionControl;
  const log = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

  before(() => {
    db = migrate();
    ctrl = new DerivativeAdmissionControl(db, log);
  });

  after(() => {
    db?.close();
  });

  beforeEach(() => {
    db.pragma('foreign_keys = OFF');
    db.prepare('DELETE FROM derivative_job_queue').run();
    db.prepare('DELETE FROM derivative_quota_config').run();
    // Reset quotas to defaults each test
    db.prepare(`
      INSERT INTO derivative_quota_config (quota_id, scope, scope_value, max_concurrent, max_per_hour, max_per_day)
      VALUES ('q_global', 'global', NULL, 10, 500, 5000),
             ('q_interactive', 'priority_class', 'interactive', 5, 200, 2000),
             ('q_standard', 'priority_class', 'standard', 5, 300, 3000),
             ('q_backfill', 'priority_class', 'backfill', 2, 100, 1000)
    `).run();
  });

  // ── checkAdmission ────────────────────────────────────────────────────

  describe('checkAdmission', () => {
    it('admits job when all quotas are within limits', () => {
      const result = ctrl.checkAdmission({
        priorityClass: 'standard',
        jobType: 'render.v1',
        masterId: randomUUID(),
      });
      assert.equal(result.admitted, true);
    });

    it('rejects when global concurrency exceeded', () => {
      // Set very low global limit
      ctrl.updateQuota('q_global', { max_concurrent: 1 });

      // Insert a processing job
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO derivative_job_queue (job_id, job_type, master_id, priority, state, idempotency_key, payload_json, created_at, updated_at)
        VALUES (?, 'render.v1', ?, 5, 'processing', ?, '{}', ?, ?)
      `).run(randomUUID(), randomUUID(), randomUUID(), now, now);

      const result = ctrl.checkAdmission({
        priorityClass: 'standard',
        jobType: 'render.v1',
        masterId: randomUUID(),
      });
      assert.equal(result.admitted, false);
      assert.ok(result.reason?.includes('concurrency'));
    });

    it('rejects when class concurrency exceeded', () => {
      // Set very low backfill limit
      ctrl.updateQuota('q_backfill', { max_concurrent: 1 });

      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO derivative_job_queue (job_id, job_type, master_id, priority, state, idempotency_key, payload_json, priority_class, created_at, updated_at)
        VALUES (?, 'render.v1', ?, 9, 'processing', ?, '{}', 'backfill', ?, ?)
      `).run(randomUUID(), randomUUID(), randomUUID(), now, now);

      const result = ctrl.checkAdmission({
        priorityClass: 'backfill',
        jobType: 'render.v1',
        masterId: randomUUID(),
      });
      assert.equal(result.admitted, false);
      assert.ok(result.reason?.includes('backfill'));
    });

    it('rejects when global hourly limit exceeded', () => {
      ctrl.updateQuota('q_global', { max_per_hour: 2 });

      const now = new Date().toISOString();
      for (let i = 0; i < 3; i++) {
        db.prepare(`
          INSERT INTO derivative_job_queue (job_id, job_type, master_id, priority, state, idempotency_key, payload_json, completed_at, created_at, updated_at)
          VALUES (?, 'render.v1', ?, 5, 'completed', ?, '{}', ?, ?, ?)
        `).run(randomUUID(), randomUUID(), randomUUID(), now, now, now);
      }

      const result = ctrl.checkAdmission({
        priorityClass: 'standard',
        jobType: 'render.v1',
        masterId: randomUUID(),
      });
      assert.equal(result.admitted, false);
      assert.ok(result.reason?.includes('hourly'));
    });
  });

  // ── assignPriority ────────────────────────────────────────────────────

  describe('assignPriority', () => {
    it('interactive gets lowest priority number (highest priority)', () => {
      const p = ctrl.assignPriority('interactive', 'render.v1');
      assert.ok(p <= 4);
    });

    it('backfill gets highest priority number (lowest priority)', () => {
      const p = ctrl.assignPriority('backfill', 'render.v1');
      assert.ok(p >= 9);
    });

    it('standard is between interactive and backfill', () => {
      const pi = ctrl.assignPriority('interactive', 'render.v1');
      const ps = ctrl.assignPriority('standard', 'render.v1');
      const pb = ctrl.assignPriority('backfill', 'render.v1');
      assert.ok(pi < ps);
      assert.ok(ps < pb);
    });

    it('analyze has higher priority than render within same class', () => {
      const pa = ctrl.assignPriority('standard', 'analyze.v1');
      const pr = ctrl.assignPriority('standard', 'render.v1');
      assert.ok(pa < pr);
    });
  });

  // ── Quota CRUD ────────────────────────────────────────────────────────

  describe('quota management', () => {
    it('lists all quotas', () => {
      const quotas = ctrl.listQuotas();
      assert.ok(quotas.length >= 4);
    });

    it('gets quota by scope', () => {
      const q = ctrl.getQuota('global', null);
      assert.ok(q);
      assert.equal(q!.scope, 'global');
    });

    it('gets quota by priority class', () => {
      const q = ctrl.getQuota('priority_class', 'interactive');
      assert.ok(q);
      assert.equal(q!.scope_value, 'interactive');
    });

    it('updates quota limits', () => {
      ctrl.updateQuota('q_global', { max_concurrent: 20, max_per_hour: 1000 });
      const q = ctrl.getQuota('global', null);
      assert.equal(q!.max_concurrent, 20);
      assert.equal(q!.max_per_hour, 1000);
    });

    it('deactivates a quota', () => {
      ctrl.updateQuota('q_backfill', { is_active: 0 });
      const q = ctrl.getQuota('priority_class', 'backfill');
      assert.equal(q, null); // inactive quotas not returned
    });
  });

  // ── Global Config ─────────────────────────────────────────────────────

  describe('global config', () => {
    it('gets a config value', () => {
      ctrl.setGlobalConfig('test_key', 'test_value');
      assert.equal(ctrl.getGlobalConfig('test_key'), 'test_value');
    });

    it('returns null for missing config', () => {
      assert.equal(ctrl.getGlobalConfig('nonexistent'), null);
    });

    it('updates existing config value', () => {
      ctrl.setGlobalConfig('test_key', 'initial');
      ctrl.setGlobalConfig('test_key', 'updated', 'admin-user');
      assert.equal(ctrl.getGlobalConfig('test_key'), 'updated');
    });

    it('lists all config entries', () => {
      ctrl.setGlobalConfig('key1', 'val1');
      ctrl.setGlobalConfig('key2', 'val2');
      const configs = ctrl.listGlobalConfig();
      assert.ok(configs.length >= 2);
    });
  });
});
