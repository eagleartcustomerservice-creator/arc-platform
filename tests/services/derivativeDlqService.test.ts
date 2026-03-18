import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { DerivativeDlqService } from '../../dist-app/services/derivativeDlqService.js';

describe('DerivativeDlqService', () => {
  let db: any;
  let dlq: DerivativeDlqService;
  const log = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

  before(() => {
    db = migrate();
    dlq = new DerivativeDlqService(db, log);
  });

  after(() => {
    db?.close();
  });

  beforeEach(() => {
    db.pragma('foreign_keys = OFF');
    db.prepare('DELETE FROM derivative_job_queue').run();
  });

  function insertJob(overrides: Partial<Record<string, any>> = {}) {
    const now = new Date().toISOString();
    const jobId = overrides.job_id || randomUUID();
    db.prepare(`
      INSERT INTO derivative_job_queue (
        job_id, job_type, master_id, priority, state, idempotency_key, payload_json,
        attempts, max_attempts, last_error, priority_class, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      jobId,
      overrides.job_type || 'render.v1',
      overrides.master_id || randomUUID(),
      overrides.priority || 5,
      overrides.state || 'failed',
      overrides.idempotency_key || randomUUID(),
      overrides.payload_json || '{}',
      overrides.attempts || 3,
      overrides.max_attempts || 3,
      overrides.last_error || 'Some error',
      overrides.priority_class || 'standard',
      now, now,
    );
    return jobId;
  }

  // ── moveToDlq ─────────────────────────────────────────────────────────

  describe('moveToDlq', () => {
    it('moves a failed job to dead_letter state', () => {
      const jobId = insertJob({ state: 'failed' });
      dlq.moveToDlq(jobId, 'exceeded retries', 'transient');

      const job = db.prepare('SELECT * FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
      assert.equal(job.state, 'dead_letter');
      assert.equal(job.dlq_reason, 'exceeded retries');
      assert.equal(job.error_category, 'transient');
      assert.ok(job.dlq_at);
    });

    it('moves an abandoned job to dead_letter', () => {
      const jobId = insertJob({ state: 'abandoned' });
      dlq.moveToDlq(jobId, 'stalled', 'unknown');

      const job = db.prepare('SELECT state FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
      assert.equal(job.state, 'dead_letter');
    });

    it('throws when job is not in failed/abandoned state', () => {
      const jobId = insertJob({ state: 'pending' });
      assert.throws(() => dlq.moveToDlq(jobId, 'test', 'unknown'), /not found or not/);
    });

    it('throws for non-existent job', () => {
      assert.throws(() => dlq.moveToDlq(randomUUID(), 'test', 'unknown'), /not found/);
    });
  });

  // ── autoMoveToDlq ─────────────────────────────────────────────────────

  describe('autoMoveToDlq', () => {
    it('auto-moves failed jobs exceeding threshold', () => {
      insertJob({ state: 'failed', attempts: 5 });
      insertJob({ state: 'failed', attempts: 5 });
      insertJob({ state: 'failed', attempts: 1 }); // Below threshold

      const moved = dlq.autoMoveToDlq(3);
      assert.equal(moved, 2);
    });

    it('classifies spoof errors as deterministic', () => {
      const jobId = insertJob({ state: 'failed', attempts: 5, last_error: 'spoof detected in file' });
      dlq.autoMoveToDlq(3);

      const job = db.prepare('SELECT error_category FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
      assert.equal(job.error_category, 'deterministic');
    });

    it('classifies hash mismatch as integrity_failure', () => {
      const jobId = insertJob({ state: 'failed', attempts: 5, last_error: 'SHA-256 hash mismatch' });
      dlq.autoMoveToDlq(3);

      const job = db.prepare('SELECT error_category FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
      assert.equal(job.error_category, 'integrity_failure');
    });

    it('returns 0 when no jobs exceed threshold', () => {
      insertJob({ state: 'failed', attempts: 1 });
      const moved = dlq.autoMoveToDlq(3);
      assert.equal(moved, 0);
    });
  });

  // ── retryFromDlq ──────────────────────────────────────────────────────

  describe('retryFromDlq', () => {
    it('resets a DLQ job to pending with 0 attempts', () => {
      const jobId = insertJob({ state: 'failed' });
      dlq.moveToDlq(jobId, 'test', 'transient');

      dlq.retryFromDlq(jobId, 'admin-user');

      const job = db.prepare('SELECT * FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
      assert.equal(job.state, 'pending');
      assert.equal(job.attempts, 0);
      assert.equal(job.dlq_resolution, 'retried');
      assert.equal(job.dlq_resolved_by, 'admin-user');
      assert.ok(job.dlq_resolved_at);
      assert.equal(job.last_error, null);
    });
  });

  // ── skipFromDlq ───────────────────────────────────────────────────────

  describe('skipFromDlq', () => {
    it('marks a DLQ job as skipped', () => {
      const jobId = insertJob({ state: 'failed' });
      dlq.moveToDlq(jobId, 'test', 'deterministic');

      dlq.skipFromDlq(jobId, 'admin-user');

      const job = db.prepare('SELECT * FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
      assert.equal(job.state, 'dead_letter'); // stays in DLQ
      assert.equal(job.dlq_resolution, 'skipped');
      assert.equal(job.dlq_resolved_by, 'admin-user');
    });
  });

  // ── resolveManual ─────────────────────────────────────────────────────

  describe('resolveManual', () => {
    it('marks a DLQ job as manually resolved', () => {
      const jobId = insertJob({ state: 'failed' });
      dlq.moveToDlq(jobId, 'test', 'unknown');

      dlq.resolveManual(jobId, 'ops-user');

      const job = db.prepare('SELECT * FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
      assert.equal(job.dlq_resolution, 'manual_fix');
      assert.equal(job.dlq_resolved_by, 'ops-user');
    });
  });

  // ── listDlqJobs ───────────────────────────────────────────────────────

  describe('listDlqJobs', () => {
    it('lists all DLQ jobs', () => {
      const j1 = insertJob({ state: 'failed', last_error: 'spoof detected' });
      const j2 = insertJob({ state: 'failed', last_error: 'timeout' });
      dlq.moveToDlq(j1, 'test', 'deterministic');
      dlq.moveToDlq(j2, 'test', 'transient');

      const jobs = dlq.listDlqJobs();
      assert.equal(jobs.length, 2);
    });

    it('filters by error category', () => {
      const j1 = insertJob({ state: 'failed' });
      const j2 = insertJob({ state: 'failed' });
      dlq.moveToDlq(j1, 'test', 'deterministic');
      dlq.moveToDlq(j2, 'test', 'transient');

      const jobs = dlq.listDlqJobs({ errorCategory: 'deterministic' });
      assert.equal(jobs.length, 1);
      assert.equal(jobs[0].error_category, 'deterministic');
    });

    it('filters by resolved status', () => {
      const j1 = insertJob({ state: 'failed' });
      const j2 = insertJob({ state: 'failed' });
      dlq.moveToDlq(j1, 'test', 'deterministic');
      dlq.moveToDlq(j2, 'test', 'transient');
      dlq.skipFromDlq(j1, 'admin');

      const unresolved = dlq.listDlqJobs({ resolved: false });
      assert.equal(unresolved.length, 1);

      const resolved = dlq.listDlqJobs({ resolved: true });
      assert.equal(resolved.length, 1);
    });

    it('supports pagination', () => {
      for (let i = 0; i < 5; i++) {
        const jid = insertJob({ state: 'failed' });
        dlq.moveToDlq(jid, 'test', 'unknown');
      }

      const page1 = dlq.listDlqJobs({ limit: 3, offset: 0 });
      assert.equal(page1.length, 3);

      const page2 = dlq.listDlqJobs({ limit: 3, offset: 3 });
      assert.equal(page2.length, 2);
    });
  });

  // ── getDlqStats ───────────────────────────────────────────────────────

  describe('getDlqStats', () => {
    it('returns aggregate stats', () => {
      const j1 = insertJob({ state: 'failed' });
      const j2 = insertJob({ state: 'failed' });
      const j3 = insertJob({ state: 'failed' });
      dlq.moveToDlq(j1, 'test', 'deterministic');
      dlq.moveToDlq(j2, 'test', 'transient');
      dlq.moveToDlq(j3, 'test', 'deterministic');
      dlq.skipFromDlq(j3, 'admin');

      const stats = dlq.getDlqStats();
      assert.equal(stats.total, 3);
      assert.equal(stats.unresolved, 2);
      assert.equal(stats.by_category['deterministic'], 2);
      assert.equal(stats.by_category['transient'], 1);
      assert.equal(stats.by_resolution['skipped'], 1);
    });

    it('returns empty stats when no DLQ jobs', () => {
      const stats = dlq.getDlqStats();
      assert.equal(stats.total, 0);
      assert.equal(stats.unresolved, 0);
    });
  });

  // ── getDlqJob ─────────────────────────────────────────────────────────

  describe('getDlqJob', () => {
    it('returns a DLQ job by ID', () => {
      const jobId = insertJob({ state: 'failed' });
      dlq.moveToDlq(jobId, 'test', 'transient');

      const job = dlq.getDlqJob(jobId);
      assert.ok(job);
      assert.equal(job!.job_id, jobId);
      assert.equal(job!.state, 'dead_letter');
    });

    it('returns null for non-DLQ job', () => {
      const jobId = insertJob({ state: 'pending' });
      assert.equal(dlq.getDlqJob(jobId), null);
    });
  });

  // ── classifyError ─────────────────────────────────────────────────────

  describe('classifyError (static)', () => {
    it('classifies spoof as deterministic', () => {
      assert.equal(DerivativeDlqService.classifyError('spoof detected'), 'deterministic');
    });

    it('classifies decode_failed as deterministic', () => {
      assert.equal(DerivativeDlqService.classifyError('decode_failed: corrupt header'), 'deterministic');
    });

    it('classifies hash mismatch as integrity_failure', () => {
      assert.equal(DerivativeDlqService.classifyError('SHA256 hash mismatch'), 'integrity_failure');
    });

    it('classifies timeout as transient', () => {
      assert.equal(DerivativeDlqService.classifyError('operation timeout'), 'transient');
    });

    it('classifies quota exceeded', () => {
      assert.equal(DerivativeDlqService.classifyError('quota limit reached'), 'quota_exceeded');
    });

    it('classifies unknown errors', () => {
      assert.equal(DerivativeDlqService.classifyError('some random error'), 'unknown');
    });
  });
});
