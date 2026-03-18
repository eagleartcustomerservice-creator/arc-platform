/**
 * EtlRunner Tests
 *
 * Covers: idempotency, retry taxonomy, deadletter, backoff policies,
 * asset_readiness fan-in gate, stats, markForReplay.
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EtlRunner, EtlError } from '../../dist-app/services/etlRunner.js';

// Minimal logger stub
const log: any = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  child: () => log,
};

describe('EtlRunner', () => {
  let db: any;
  let runner: EtlRunner;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    runner = new EtlRunner(db, log);
  });

  // ── Idempotency ────────────────────────────────────────────────────────────

  describe('idempotency', () => {
    it('returns succeeded on first run', async () => {
      const key = `test.idempotency.v1|entity:id-001|hash-abc|v1`;
      let called = 0;
      const result = await runner.run({
        jobName: 'test.idempotency.v1',
        entityType: 'entity',
        entityId: 'id-001',
        idempotencyKey: key,
        handler: async () => { called++; return { done: true }; },
      });
      assert.equal(result.status, 'succeeded');
      assert.equal(called, 1);
      assert.deepEqual(result.result, { done: true });
    });

    it('returns duplicate on second run with same key', async () => {
      const key = `test.idempotency.v1|entity:id-002|hash-dup|v1`;
      await runner.run({
        jobName: 'test.idempotency.v1',
        entityType: 'entity',
        entityId: 'id-002',
        idempotencyKey: key,
        handler: async () => ({ done: true }),
      });

      let called = 0;
      const result = await runner.run({
        jobName: 'test.idempotency.v1',
        entityType: 'entity',
        entityId: 'id-002',
        idempotencyKey: key,
        handler: async () => { called++; return { done: true }; },
      });
      assert.equal(result.status, 'duplicate');
      assert.equal(called, 0); // handler NOT called
    });

    it('different idempotency key runs fresh', async () => {
      const key1 = `test.idempotency.v1|entity:id-003|hash-v1|v1`;
      const key2 = `test.idempotency.v1|entity:id-003|hash-v2|v1`;
      let calls = 0;

      await runner.run({ jobName: 'test.idempotency.v1', entityType: 'entity', entityId: 'id-003', idempotencyKey: key1, handler: async () => { calls++; } });
      await runner.run({ jobName: 'test.idempotency.v1', entityType: 'entity', entityId: 'id-003', idempotencyKey: key2, handler: async () => { calls++; } });

      assert.equal(calls, 2); // both ran
    });
  });

  // ── Success path ───────────────────────────────────────────────────────────

  describe('success path', () => {
    it('stores result_summary as JSON', async () => {
      const key = `test.result.v1|entity:id-004|hash-r|v1`;
      const result = await runner.run({
        jobName: 'test.result.v1',
        entityType: 'entity',
        entityId: 'id-004',
        idempotencyKey: key,
        handler: async () => ({ answer: 42, label: 'ok' }),
      });
      assert.equal(result.status, 'succeeded');
      assert.deepEqual(result.result, { answer: 42, label: 'ok' });

      const row = db.prepare(`SELECT result_summary FROM job_runs WHERE idempotency_key = ?`).get(key) as any;
      assert.deepEqual(JSON.parse(row.result_summary), { answer: 42, label: 'ok' });
    });

    it('records finished_at', async () => {
      const key = `test.timing.v1|entity:id-005|hash-t|v1`;
      await runner.run({ jobName: 'test.timing.v1', entityType: 'entity', entityId: 'id-005', idempotencyKey: key, handler: async () => {} });
      const row = db.prepare(`SELECT finished_at FROM job_runs WHERE idempotency_key = ?`).get(key) as any;
      assert.ok(row.finished_at, 'finished_at should be set');
    });
  });

  // ── Failure taxonomy — immediate deadletter ────────────────────────────────

  describe('immediate deadletter errors', () => {
    for (const code of ['E_INPUT_INVALID', 'E_POLICY_VIOLATION', 'E_CORRUPT_ARTIFACT', 'E_CONFLICT'] as const) {
      it(`deadletters immediately on ${code}`, async () => {
        const key = `test.deadletter.${code}.v1|entity:dl-${code}|hash|v1`;
        const result = await runner.run({
          jobName: `test.deadletter.${code}.v1`,
          entityType: 'entity',
          entityId: `dl-${code}`,
          idempotencyKey: key,
          handler: async () => { throw new EtlError(code, `test ${code}`); },
        });
        assert.equal(result.status, 'deadletter', `${code} should deadletter immediately`);
        assert.equal(result.errorCode, code);
      });
    }
  });

  // ── Failure taxonomy — retry-eligible ─────────────────────────────────────

  describe('retry-eligible errors', () => {
    it('marks failed (not deadletter) on E_IO_TRANSIENT', async () => {
      const key = `test.retry.io.v1|entity:retry-io|hash|v1`;
      const result = await runner.run({
        jobName: 'test.retry.io.v1',
        entityType: 'entity',
        entityId: 'retry-io',
        idempotencyKey: key,
        handler: async () => { throw new EtlError('E_IO_TRANSIENT', 'network blip'); },
      });
      assert.equal(result.status, 'failed');
      assert.equal(result.errorCode, 'E_IO_TRANSIENT');

      const row = db.prepare(`SELECT status, next_retry_at FROM job_runs WHERE idempotency_key = ?`).get(key) as any;
      assert.equal(row.status, 'failed');
      assert.ok(row.next_retry_at, 'next_retry_at should be scheduled');
    });

    it('marks failed on E_DEP_NOT_READY', async () => {
      const key = `test.retry.dep.v1|entity:retry-dep|hash|v1`;
      const result = await runner.run({
        jobName: 'test.retry.dep.v1',
        entityType: 'entity',
        entityId: 'retry-dep',
        idempotencyKey: key,
        retryPolicy: 'dependency_wait',
        handler: async () => { throw new EtlError('E_DEP_NOT_READY', 'upstream not ready'); },
      });
      assert.equal(result.status, 'failed');
      assert.equal(result.errorCode, 'E_DEP_NOT_READY');
    });
  });

  // ── E_BUG — retry once then deadletter ────────────────────────────────────

  describe('E_BUG handling', () => {
    it('deadletters after second E_BUG attempt', async () => {
      const key = `test.bug.v1|entity:bug-01|hash|v1`;

      // First attempt — should fail (attempt 1)
      const r1 = await runner.run({
        jobName: 'test.bug.v1',
        entityType: 'entity',
        entityId: 'bug-01',
        idempotencyKey: key,
        handler: async () => { throw new EtlError('E_BUG', 'unexpected error'); },
      });
      assert.equal(r1.status, 'failed', 'first E_BUG should be retryable (fail)');

      // Manually reset status to 'queued' to allow re-entry
      db.prepare(`UPDATE job_runs SET status = 'queued' WHERE idempotency_key = ?`).run(key);

      // Second attempt — should deadletter (attempt 2 > bugMaxAttempts=1)
      const r2 = await runner.run({
        jobName: 'test.bug.v1',
        entityType: 'entity',
        entityId: 'bug-01',
        idempotencyKey: key,
        handler: async () => { throw new EtlError('E_BUG', 'unexpected error again'); },
      });
      assert.equal(r2.status, 'deadletter', 'second E_BUG should deadletter');
    });

    it('treats unexpected exceptions as E_BUG', async () => {
      const key = `test.unexpected.v1|entity:bug-02|hash|v1`;
      const result = await runner.run({
        jobName: 'test.unexpected.v1',
        entityType: 'entity',
        entityId: 'bug-02',
        idempotencyKey: key,
        handler: async () => { throw new Error('something exploded'); },
      });
      assert.equal(result.errorCode, 'E_BUG');
    });
  });

  // ── Timeout ───────────────────────────────────────────────────────────────

  describe('timeout', () => {
    it('returns E_TIMEOUT when handler exceeds timeoutMs', async () => {
      const key = `test.timeout.v1|entity:to-01|hash|v1`;
      const result = await runner.run({
        jobName: 'test.timeout.v1',
        entityType: 'entity',
        entityId: 'to-01',
        idempotencyKey: key,
        timeoutMs: 50,
        handler: async () => new Promise(r => setTimeout(r, 500)),
      });
      assert.equal(result.errorCode, 'E_TIMEOUT');
    });
  });

  // ── Deadletter replay ──────────────────────────────────────────────────────

  describe('markForReplay', () => {
    it('requeues a deadletter job', async () => {
      const key = `test.replay.v1|entity:rep-01|hash|v1`;
      await runner.run({
        jobName: 'test.replay.v1',
        entityType: 'entity',
        entityId: 'rep-01',
        idempotencyKey: key,
        handler: async () => { throw new EtlError('E_INPUT_INVALID', 'bad input'); },
      });

      const before = db.prepare(`SELECT run_id, status FROM job_runs WHERE idempotency_key = ?`).get(key) as any;
      assert.equal(before.status, 'deadletter');

      runner.markForReplay(before.run_id);

      const after = db.prepare(`SELECT status, force_replay FROM job_runs WHERE run_id = ?`).get(before.run_id) as any;
      assert.equal(after.status, 'queued');
      assert.equal(after.force_replay, 1);
    });
  });

  // ── Stats ──────────────────────────────────────────────────────────────────

  describe('getStats', () => {
    it('returns aggregate counts by status', () => {
      const stats = runner.getStats();
      assert.ok(typeof stats === 'object');
      // At least some runs were created in prior tests
      const total = Object.values(stats).reduce((s: number, v: any) => s + Number(v), 0);
      assert.ok(total > 0, 'should have some job_runs');
    });
  });

  describe('listJobs', () => {
    it('filters by status', () => {
      const succeeded = runner.listJobs({ status: 'succeeded' });
      assert.ok(Array.isArray(succeeded));
      for (const j of succeeded) {
        assert.equal(j.status, 'succeeded');
      }
    });

    it('filters by job name prefix', () => {
      const jobs = runner.listJobs({ jobNamePrefix: 'test.idempotency' });
      assert.ok(jobs.length >= 2);
      for (const j of jobs) {
        assert.ok(j.job_name.startsWith('test.idempotency'));
      }
    });
  });

  // ── Asset Readiness (fan-in gate) ─────────────────────────────────────────

  describe('asset_readiness', () => {
    it('sets and reads readiness flags', () => {
      // Need a master_assets row for the FK (or pragma off)
      db.pragma('foreign_keys = OFF');
      const assetId = 'asset-readiness-test-001';

      assert.equal(runner.isEvidenceReady(assetId), false);

      runner.setReadinessFlag(assetId, 'has_master_hash');
      assert.equal(runner.isEvidenceReady(assetId), false, 'not ready until all flags set');

      runner.setReadinessFlag(assetId, 'has_fingerprint');
      runner.setReadinessFlag(assetId, 'has_calibration');
      assert.equal(runner.isEvidenceReady(assetId), false, 'still missing qc');

      runner.setReadinessFlag(assetId, 'has_qc');
      assert.equal(runner.isEvidenceReady(assetId), true, 'all flags set → ready');
    });

    it('setReadinessFlag is idempotent (ON CONFLICT DO UPDATE)', () => {
      db.pragma('foreign_keys = OFF');
      const assetId = 'asset-readiness-test-002';

      runner.setReadinessFlag(assetId, 'has_master_hash');
      runner.setReadinessFlag(assetId, 'has_master_hash'); // second call — should not throw
      runner.setReadinessFlag(assetId, 'has_master_hash');

      const row = db.prepare(`SELECT has_master_hash FROM asset_readiness WHERE master_asset_id = ?`).get(assetId) as any;
      assert.equal(row.has_master_hash, 1);
    });

    it('markEvidenceReady sets evidence_ready_at', () => {
      db.pragma('foreign_keys = OFF');
      const assetId = 'asset-readiness-test-003';

      for (const flag of ['has_master_hash', 'has_fingerprint', 'has_calibration', 'has_qc'] as const) {
        runner.setReadinessFlag(assetId, flag);
      }

      runner.markEvidenceReady(assetId, 'ep-xxx-123');
      const row = db.prepare(`SELECT evidence_ready_at, evidence_packet_id FROM asset_readiness WHERE master_asset_id = ?`).get(assetId) as any;
      assert.ok(row.evidence_ready_at);
      assert.equal(row.evidence_packet_id, 'ep-xxx-123');
    });

    it('markPassportIssued sets passport_issued_at', () => {
      db.pragma('foreign_keys = OFF');
      const assetId = 'asset-readiness-test-004';
      runner.setReadinessFlag(assetId, 'has_master_hash');
      runner.markPassportIssued(assetId, 'psp-test-123');

      const row = db.prepare(`SELECT passport_issued_at, passport_id FROM asset_readiness WHERE master_asset_id = ?`).get(assetId) as any;
      assert.ok(row.passport_issued_at);
      assert.equal(row.passport_id, 'psp-test-123');
    });
  });
});
