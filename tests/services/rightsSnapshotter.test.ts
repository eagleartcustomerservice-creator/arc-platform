/**
 * RightsSnapshotter Tests
 *
 * Covers: run(), getStats(), getRecentRuns(), concurrency guard,
 * snapshot change detection, start/stop scheduling.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { RightsSnapshotter } from '../../dist-app/services/rightsSnapshotter.js';
import { RightsEngine } from '../../dist-app/services/rightsEngine.js';

const MASTER_ID = 'rsnap-master-1';
const PERSON_ID = 'rsnap-person-1';

describe('RightsSnapshotter', () => {
  let db: any;
  let snapshotter: RightsSnapshotter;
  let rightsEngine: RightsEngine;
  const now = new Date().toISOString();

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    snapshotter = new RightsSnapshotter(db);
    rightsEngine = new RightsEngine(db);

    // Seed minimal data
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'Snap User', ?, ?)`,
    ).run(PERSON_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'Snap Master', 'era-1', 'mastered', 'active_circulation', 'fp-rsnap-1', ?, ?)`,
    ).run(MASTER_ID, PERSON_ID, now, now);
  });

  after(() => {
    // Ensure any started intervals are stopped
    if (snapshotter.isRunning) snapshotter.stop();
  });

  // ── run() with no passports ────────────────────────────────────────────────

  describe('run() — no passports with active policy', () => {
    it('returns a SnapshotterRunResult with run_id', () => {
      const result = snapshotter.run('manual');
      assert.ok(typeof result.run_id === 'string' && result.run_id.length > 0);
    });

    it('processes 0 passports when none have active policies', () => {
      const result = snapshotter.run('manual');
      assert.equal(result.passports_processed, 0);
      assert.equal(result.snapshots_written, 0);
      assert.equal(result.errors, 0);
    });

    it('trigger is recorded correctly', () => {
      const result = snapshotter.run('startup');
      assert.equal(result.trigger, 'startup');
    });

    it('duration_ms is a non-negative number', () => {
      const result = snapshotter.run('manual');
      assert.ok(result.duration_ms >= 0);
    });
  });

  // ── run() with passports having active policies ───────────────────────────

  describe('run() — passports with active policy', () => {
    let passportId: string;

    before(() => {
      // Issue a passport + publish a policy
      const signerKeyId = db
        .prepare(
          `INSERT INTO signer_keys (org_id, kid, alg, public_key, status, created_at)
           VALUES ('arc', 'rsnap-kid-1', 'ed25519', 'dGVzdA==', 'active', ?)
           RETURNING key_id`,
        )
        .get(now)?.key_id;

      passportId = db
        .prepare(
          `INSERT INTO passports (master_asset_id, issuer_org_id, status, created_at, updated_at)
           VALUES (?, 'arc-test', 'valid', ?, ?)
           RETURNING passport_id`,
        )
        .get(MASTER_ID, now, now)?.passport_id;

      db.prepare(
        `INSERT INTO passport_versions
           (passport_id, version, passport_json, passport_hash, signed_at, signer_key_id, reason_code)
         VALUES (?, 1, '{}', 'aabbcc', ?, ?, 'initial')`,
      ).run(passportId, now, signerKeyId);

      // Publish an active rights policy
      rightsEngine.publishPolicy(
        MASTER_ID,
        {
          policy_id: 'rsnap-policy-1',
          version: 1,
          default_effect: 'allow',
          statements: [],
          issued_at: now,
          issued_by: 'arc-test',
        },
        'arc-test',
      );
    });

    it('processes at least 1 passport with an active policy', () => {
      const result = snapshotter.run('manual');
      assert.ok(result.passports_processed >= 1);
    });

    it('writes at least 1 snapshot', () => {
      const result = snapshotter.run('manual');
      assert.ok(result.snapshots_written >= 1);
    });

    it('errors = 0 on clean run', () => {
      const result = snapshotter.run('manual');
      assert.equal(result.errors, 0);
    });

    it('run is recorded in rights_snapshotter_runs table', () => {
      snapshotter.run('manual');
      const runs = snapshotter.getRecentRuns(5);
      assert.ok(runs.length > 0);
      assert.ok(runs[0].completed_at !== null);
    });

    it('detects no changes when policy unchanged between runs', () => {
      // Run twice with same policy → second run should see 0 changed hashes
      snapshotter.run('manual');
      const result2 = snapshotter.run('manual');
      assert.equal(result2.snapshots_changed, 0);
    });
  });

  // ── getStats ──────────────────────────────────────────────────────────────

  describe('getStats', () => {
    it('returns stats with expected fields', () => {
      const stats = snapshotter.getStats();
      assert.ok(typeof stats.total_runs === 'number');
      assert.ok(typeof stats.last_run_passports === 'number');
      assert.ok(typeof stats.last_run_snapshots === 'number');
      assert.ok(typeof stats.last_run_errors === 'number');
    });

    it('total_runs > 0 after runs above', () => {
      const stats = snapshotter.getStats();
      assert.ok(stats.total_runs > 0);
    });

    it('last_run_at is an ISO string', () => {
      const stats = snapshotter.getStats();
      assert.ok(typeof stats.last_run_at === 'string');
      assert.ok(new Date(stats.last_run_at!).getFullYear() > 2020);
    });
  });

  // ── getRecentRuns ─────────────────────────────────────────────────────────

  describe('getRecentRuns', () => {
    it('returns array of run records', () => {
      const runs = snapshotter.getRecentRuns(5);
      assert.ok(Array.isArray(runs));
      assert.ok(runs.length > 0);
    });

    it('respects limit', () => {
      const runs = snapshotter.getRecentRuns(1);
      assert.equal(runs.length, 1);
    });

    it('each run has run_id, trigger, started_at', () => {
      const runs = snapshotter.getRecentRuns(3);
      for (const r of runs) {
        assert.ok(typeof r.run_id === 'string');
        assert.ok(['scheduled', 'manual', 'startup'].includes(r.trigger));
        assert.ok(typeof r.started_at === 'string');
      }
    });
  });

  // ── start / stop / isRunning ──────────────────────────────────────────────

  describe('start / stop / isRunning', () => {
    it('isRunning is false before start()', () => {
      const s2 = new RightsSnapshotter(db);
      assert.equal(s2.isRunning, false);
    });

    it('isRunning is true after start()', () => {
      const s2 = new RightsSnapshotter(db);
      s2.start(60_000); // 60s interval — won't fire during test
      assert.equal(s2.isRunning, true);
      s2.stop();
    });

    it('isRunning is false after stop()', () => {
      const s2 = new RightsSnapshotter(db);
      s2.start(60_000);
      s2.stop();
      assert.equal(s2.isRunning, false);
    });

    it('calling start() twice does not create two intervals', () => {
      const s2 = new RightsSnapshotter(db);
      s2.start(60_000);
      s2.start(60_000); // second call should be no-op
      assert.equal(s2.isRunning, true);
      s2.stop();
      assert.equal(s2.isRunning, false);
    });
  });

  // ── concurrency guard ─────────────────────────────────────────────────────

  describe('concurrency guard', () => {
    it('skips if a run is already in-progress (no completed_at)', () => {
      // Manually insert an in-progress run (no completed_at)
      const fakeRunId = db
        .prepare(
          `INSERT INTO rights_snapshotter_runs (trigger)
           VALUES ('scheduled')
           RETURNING run_id`,
        )
        .get()?.run_id;

      const result = snapshotter.run('manual');

      // Should return the existing run_id and process 0
      assert.equal(result.run_id, fakeRunId);
      assert.equal(result.passports_processed, 0);

      // Clean up: mark the fake run as complete
      db.prepare(`UPDATE rights_snapshotter_runs SET completed_at = ? WHERE run_id = ?`)
        .run(new Date().toISOString(), fakeRunId);
    });
  });
});
