import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { runCMSscan } from '../../dist-app/src/cortex/tools/cmsScanner.js';
import { createCertificate } from '../../dist-app/src/cortex/tools/certificateGenerator.js';
import { manageLicense } from '../../dist-app/src/cortex/tools/licenseManager.js';
import { anchorBlockchain } from '../../dist-app/src/cortex/tools/ledgerAnchor.js';

describe('Cortex Tool Implementations', () => {
  let db: Database.Database;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');

    // Create minimal tables needed by the tools
    db.exec(`
      CREATE TABLE IF NOT EXISTS master_assets (
        master_id TEXT PRIMARY KEY,
        creator_person_id TEXT NOT NULL,
        title TEXT NOT NULL,
        era_id TEXT NOT NULL DEFAULT 'era-1',
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT 'abc123',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS cms_sessions (
        session_id TEXT PRIMARY KEY,
        asset_id TEXT,
        status TEXT DEFAULT 'open',
        created_at TEXT DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS cms_scorecards (
        scorecard_id TEXT PRIMARY KEY,
        session_id TEXT,
        de00_mean REAL DEFAULT 0,
        passed INTEGER DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS cortex_audit_chain (
        chain_id TEXT PRIMARY KEY,
        trace_id TEXT NOT NULL,
        chain_hash TEXT NOT NULL,
        proof_sha256 TEXT NOT NULL,
        extras_json TEXT,
        previous_hash TEXT,
        sequence_num INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    // Seed test data
    db.prepare(`INSERT INTO people (person_id, identity_type, full_name) VALUES (?, 'artist', ?)`).run('p-1', 'Test Artist');
    db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title) VALUES (?, ?, ?)`).run('ma-1', 'p-1', 'Test Asset');
  });

  after(() => {
    db.close();
  });

  // ── cmsScanner ──

  describe('runCMSscan', () => {
    it('returns fallback without deps', async () => {
      const result = await runCMSscan('asset-1');
      assert.equal(result.assetId, 'asset-1');
      assert.equal(result.status, 'no_bridge');
    });

    it('returns clean status with mock bridge', async () => {
      const mockBridge = {
        batchAnalyze: () => ({ total_sessions: 5, failing_sessions: 0, failures: [] }),
        suggestCorrection: () => ({ session_id: 'asset-1', issues: [], suggested_ops: {} }),
      } as any;
      const result = await runCMSscan('asset-1', { cmsAutomation: mockBridge });
      assert.equal(result.status, 'clean');
      assert.equal(result.failures.length, 0);
    });

    it('returns issues_found when failures exist', async () => {
      const mockBridge = {
        batchAnalyze: () => ({
          total_sessions: 10,
          failing_sessions: 2,
          failures: [{ session_id: 's1' }, { session_id: 's2' }],
        }),
        suggestCorrection: () => ({ session_id: 'asset-1', issues: [{ metric: 'de00_mean', suggestion: 'too warm' }], suggested_ops: { white_balance: { temperature: 5200 } } }),
      } as any;
      const result = await runCMSscan('asset-1', { cmsAutomation: mockBridge });
      assert.equal(result.status, 'issues_found');
      assert.equal(result.failures.length, 2);
      assert.equal(result.suggestions.length, 1);
    });
  });

  // ── certificateGenerator ──

  describe('createCertificate', () => {
    it('returns fallback without deps', async () => {
      const result = await createCertificate('asset-1', 95);
      assert.equal(result.status, 'no_db');
    });

    it('returns asset_not_found for missing asset', async () => {
      const result = await createCertificate('nonexistent', 95, { db });
      assert.equal(result.status, 'asset_not_found');
    });
  });

  // ── licenseManager ──

  describe('manageLicense', () => {
    it('returns fallback without deps', async () => {
      const result = await manageLicense('create', {});
      assert.equal(result.status, 'no_db');
    });

    it('returns unknown_action for unrecognized actions', async () => {
      const result = await manageLicense('dance', {}, { db });
      assert.equal(result.status, 'unknown_action');
    });

    it('handles query action with not_found', async () => {
      const result = await manageLicense('query', { agreement_id: 'nonexistent' }, { db });
      assert.equal(result.status, 'not_found');
    });
  });

  // ── ledgerAnchor ──

  describe('anchorBlockchain', () => {
    it('returns no-db without deps', async () => {
      const result = await anchorBlockchain({});
      assert.equal(result, 'no-db');
    });

    it('anchors a record with db', async () => {
      const result = await anchorBlockchain({
        traceId: 'trace-test-1',
        proofSha256: 'a'.repeat(64),
      }, { db });
      // Should return a chain hash or 'anchored'
      assert.ok(typeof result === 'string');
      assert.notEqual(result, 'no-db');
    });
  });
});
