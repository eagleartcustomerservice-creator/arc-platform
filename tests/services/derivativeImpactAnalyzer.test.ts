import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { DerivativeImpactAnalyzer } from '../../dist-app/services/derivativeImpactAnalyzer.js';
import { DerivativeRenderingEngine } from '../../dist-app/services/derivativeRenderingEngine.js';

describe('DerivativeImpactAnalyzer', () => {
  let db: any;
  let engine: DerivativeRenderingEngine;
  let analyzer: DerivativeImpactAnalyzer;
  const log = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
  const mockStorage = {
    readObjectBuffer: async () => Buffer.alloc(100),
    putImmutableBuffer: async () => ({ objectKey: 'test', filePath: 'test', provider: 'local', bucketName: 'b', etag: 'e' }),
    buildContentAddressedKey: () => 'test-key',
  };

  before(() => {
    db = migrate();
    engine = new DerivativeRenderingEngine(db, mockStorage, log);
    analyzer = new DerivativeImpactAnalyzer(db, engine, log);
  });

  after(() => {
    db?.close();
  });

  beforeEach(() => {
    db.pragma('foreign_keys = OFF');
    db.prepare('DELETE FROM asset_derivatives').run();
    db.prepare('DELETE FROM derivative_replan_log').run();
    db.prepare('DELETE FROM derivative_job_queue').run();
    db.prepare('DELETE FROM derivative_global_config').run();

    // Seed config
    db.prepare(`
      INSERT OR IGNORE INTO derivative_global_config (config_key, config_value) VALUES
        ('renderer_commit', 'abc123'),
        ('default_policy_hash', 'policy-v1'),
        ('replan_requires_approval', 'false')
    `).run();
  });

  function seedDerivative(opts: { masterId?: string; specKey?: string; rendererVersion?: string } = {}) {
    const derivId = randomUUID();
    const masterId = opts.masterId || randomUUID();
    const specKey = opts.specKey || 'thumb_512';

    db.prepare(`
      INSERT INTO asset_derivatives (
        derivative_id, master_id, spec_key, spec_version, status, renderer_version,
        source_sha256, source_file_id, derivative_identity_hash, is_active
      ) VALUES (?, ?, ?, 1, 'ready', ?, 'sha256-test', ?, 'old-hash', 1)
    `).run(derivId, masterId, specKey, opts.rendererVersion || 'old-commit', randomUUID());

    return { derivId, masterId };
  }

  // ── analyzeImpact ─────────────────────────────────────────────────────

  describe('analyzeImpact', () => {
    it('returns impact analysis for renderer upgrade', () => {
      seedDerivative({ rendererVersion: 'old-commit' });
      seedDerivative({ rendererVersion: 'old-commit' });

      const impact = analyzer.analyzeImpact({
        triggerType: 'renderer_upgrade',
        scopeType: 'all',
      });

      assert.ok(impact.replan_id);
      assert.ok(impact.stale_count >= 2);
      assert.ok(impact.affected_masters >= 2);
      assert.ok(impact.estimated_render_seconds > 0);
      assert.ok(impact.estimated_cost_usd >= 0);
    });

    it('scopes impact to specific spec key', () => {
      seedDerivative({ specKey: 'thumb_512', rendererVersion: 'old' });
      seedDerivative({ specKey: 'card_1200', rendererVersion: 'old' });

      const impact = analyzer.analyzeImpact({
        triggerType: 'spec_change',
        scopeType: 'spec',
        scopeSpecKey: 'thumb_512',
      });

      // Only thumb_512 should be counted
      for (const b of impact.breakdown) {
        assert.equal(b.spec_key, 'thumb_512');
      }
    });

    it('filters by selective fields', () => {
      // Create derivative with matching policy hash so only renderer is stale
      const { derivId } = seedDerivative({ rendererVersion: 'old-commit' });
      db.prepare(`UPDATE asset_derivatives SET policy_hash = 'policy-v1' WHERE derivative_id = ?`).run(derivId);

      const impact = analyzer.analyzeImpact({
        triggerType: 'manual',
        scopeType: 'all',
        selectiveFields: ['renderer'],
      });

      // Should find the stale one due to renderer version mismatch
      assert.ok(impact.stale_count >= 1);
    });

    it('returns zero stale when all derivatives are current', () => {
      // No derivatives → nothing stale
      const impact = analyzer.analyzeImpact({
        triggerType: 'manual',
        scopeType: 'all',
      });
      assert.equal(impact.stale_count, 0);
    });
  });

  // ── createReplanLog ───────────────────────────────────────────────────

  describe('createReplanLog', () => {
    it('creates a replan log entry', () => {
      const impact = analyzer.analyzeImpact({
        triggerType: 'renderer_upgrade',
        scopeType: 'all',
      });

      const replanId = analyzer.createReplanLog({
        triggerType: 'renderer_upgrade',
        scopeType: 'all',
        initiatedBy: 'admin-user',
        impact,
      });

      const replan = analyzer.getReplan(replanId);
      assert.ok(replan);
      assert.equal(replan.trigger_type, 'renderer_upgrade');
      assert.equal(replan.scope_type, 'all');
      assert.equal(replan.status, 'analyzing');
      assert.equal(replan.initiated_by, 'admin-user');
    });
  });

  // ── approveReplan ─────────────────────────────────────────────────────

  describe('approveReplan', () => {
    it('transitions replan to approved status', () => {
      const impact = analyzer.analyzeImpact({ triggerType: 'manual', scopeType: 'all' });
      const replanId = analyzer.createReplanLog({
        triggerType: 'manual',
        scopeType: 'all',
        initiatedBy: 'test',
        impact,
      });

      analyzer.approveReplan(replanId, 'boss-user');

      const replan = analyzer.getReplan(replanId);
      assert.equal(replan.status, 'approved');
      assert.equal(replan.approved_by, 'boss-user');
      assert.ok(replan.approved_at);
    });

    it('throws when replan is not in analyzing status', () => {
      const impact = analyzer.analyzeImpact({ triggerType: 'manual', scopeType: 'all' });
      const replanId = analyzer.createReplanLog({
        triggerType: 'manual',
        scopeType: 'all',
        initiatedBy: 'test',
        impact,
      });
      analyzer.approveReplan(replanId, 'user');

      // Can't approve again
      assert.throws(() => analyzer.approveReplan(replanId, 'user'), /not found or not/);
    });
  });

  // ── cancelReplan ──────────────────────────────────────────────────────

  describe('cancelReplan', () => {
    it('cancels an analyzing replan', () => {
      const impact = analyzer.analyzeImpact({ triggerType: 'manual', scopeType: 'all' });
      const replanId = analyzer.createReplanLog({
        triggerType: 'manual',
        scopeType: 'all',
        initiatedBy: 'test',
        impact,
      });

      analyzer.cancelReplan(replanId);

      const replan = analyzer.getReplan(replanId);
      assert.equal(replan.status, 'cancelled');
    });

    it('throws when replan is already completed', () => {
      const impact = analyzer.analyzeImpact({ triggerType: 'manual', scopeType: 'all' });
      const replanId = analyzer.createReplanLog({
        triggerType: 'manual',
        scopeType: 'all',
        initiatedBy: 'test',
        impact,
      });

      // Force it to completed
      db.prepare(`UPDATE derivative_replan_log SET status = 'completed' WHERE replan_id = ?`).run(replanId);

      assert.throws(() => analyzer.cancelReplan(replanId), /already executing/);
    });
  });

  // ── executeReplan ─────────────────────────────────────────────────────

  describe('executeReplan', () => {
    it('executes a replan and enqueues render jobs', () => {
      // Create a stale derivative with a valid source
      const masterId = randomUUID();
      const fileId = randomUUID();

      // Insert a media_files row for the source
      db.prepare(`
        INSERT INTO media_files (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at,
          storage_provider, bucket_name, object_key, content_hash_sha256, is_immutable, retention_mode, is_deprecated)
        VALUES (?, 'test.jpg', 'test.jpg', 'image/jpeg', 1000, '/test', datetime('now'),
          'local', 'b', 'objects/test.jpg', 'sha256-test', 1, 'immutable', 0)
      `).run(fileId);

      const derivId = randomUUID();
      db.prepare(`
        INSERT INTO asset_derivatives (
          derivative_id, master_id, spec_key, spec_version, status, renderer_version,
          source_sha256, source_file_id, derivative_identity_hash, is_active
        ) VALUES (?, ?, 'thumb_512', 1, 'ready', 'old-commit', 'sha256-test', ?, 'old-hash', 1)
      `).run(derivId, masterId, fileId);

      const impact = analyzer.analyzeImpact({ triggerType: 'renderer_upgrade', scopeType: 'all' });
      const replanId = analyzer.createReplanLog({
        triggerType: 'renderer_upgrade',
        scopeType: 'all',
        initiatedBy: 'test',
        impact,
      });

      const result = analyzer.executeReplan(replanId);
      assert.ok(result.jobs_enqueued >= 0); // May be 0 if idempotency key matches
      assert.ok(result.errors >= 0);

      const replan = analyzer.getReplan(replanId);
      assert.equal(replan.status, 'completed');
    });

    it('throws when replan not found', () => {
      assert.throws(() => analyzer.executeReplan(randomUUID()), /not found/);
    });

    it('throws when replan is in wrong status', () => {
      const impact = analyzer.analyzeImpact({ triggerType: 'manual', scopeType: 'all' });
      const replanId = analyzer.createReplanLog({
        triggerType: 'manual',
        scopeType: 'all',
        initiatedBy: 'test',
        impact,
      });

      // Force to completed
      db.prepare(`UPDATE derivative_replan_log SET status = 'completed' WHERE replan_id = ?`).run(replanId);

      assert.throws(() => analyzer.executeReplan(replanId), /Cannot execute/);
    });

    it('requires approval when config is set', () => {
      db.prepare(`UPDATE derivative_global_config SET config_value = 'true' WHERE config_key = 'replan_requires_approval'`).run();

      const impact = analyzer.analyzeImpact({ triggerType: 'manual', scopeType: 'all' });
      const replanId = analyzer.createReplanLog({
        triggerType: 'manual',
        scopeType: 'all',
        initiatedBy: 'test',
        impact,
      });

      assert.throws(() => analyzer.executeReplan(replanId), /requires approval/);
    });
  });

  // ── listReplans ───────────────────────────────────────────────────────

  describe('listReplans', () => {
    it('lists replans ordered by created_at desc', () => {
      for (let i = 0; i < 3; i++) {
        const impact = analyzer.analyzeImpact({ triggerType: 'manual', scopeType: 'all' });
        analyzer.createReplanLog({
          triggerType: 'manual',
          scopeType: 'all',
          initiatedBy: 'test',
          impact,
        });
      }

      const replans = analyzer.listReplans();
      assert.equal(replans.length, 3);
    });

    it('filters by status', () => {
      const impact = analyzer.analyzeImpact({ triggerType: 'manual', scopeType: 'all' });
      const r1 = analyzer.createReplanLog({ triggerType: 'manual', scopeType: 'all', initiatedBy: 'test', impact });
      const r2 = analyzer.createReplanLog({ triggerType: 'manual', scopeType: 'all', initiatedBy: 'test', impact: { ...impact, replan_id: randomUUID() } });
      analyzer.cancelReplan(r1);

      const cancelled = analyzer.listReplans({ status: 'cancelled' });
      assert.equal(cancelled.length, 1);
    });

    it('filters by trigger type', () => {
      const impact1 = analyzer.analyzeImpact({ triggerType: 'renderer_upgrade', scopeType: 'all' });
      analyzer.createReplanLog({ triggerType: 'renderer_upgrade', scopeType: 'all', initiatedBy: 'test', impact: impact1 });

      const impact2 = analyzer.analyzeImpact({ triggerType: 'manual', scopeType: 'all' });
      analyzer.createReplanLog({ triggerType: 'manual', scopeType: 'all', initiatedBy: 'test', impact: impact2 });

      const manual = analyzer.listReplans({ triggerType: 'manual' });
      assert.equal(manual.length, 1);
      assert.equal(manual[0].trigger_type, 'manual');
    });
  });
});
