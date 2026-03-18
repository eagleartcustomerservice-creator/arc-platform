import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { CmsAutomationBridge } from '../../dist-app/src/cortex/intelligence/CmsAutomationBridge.js';

describe('CMS NL Edit (unit-level)', () => {
  let bridge: CmsAutomationBridge;
  let db: any;

  before(async () => {
    const Database = (await import('better-sqlite3')).default;
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');

    // Create tables needed by CmsAutomationBridge
    db.exec(`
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
      CREATE TABLE IF NOT EXISTS cms_metrics_packs (
        pack_id TEXT PRIMARY KEY,
        metrics_json TEXT DEFAULT '[]'
      );
      CREATE TABLE IF NOT EXISTS cms_edit_graphs (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        ops_json TEXT DEFAULT '[]',
        created_at TEXT DEFAULT (datetime('now'))
      );
    `);

    bridge = new CmsAutomationBridge(db);
  });

  after(() => {
    db.close();
  });

  it('parseNaturalLanguage parses "make it warmer"', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'make it warmer' });
    const opKeys = Object.keys(result.ops);
    assert.ok(opKeys.length > 0, 'Should return at least one op');
    assert.ok(result.confidence >= 0.7);
    assert.ok(result.reasoning.length > 0);
    assert.ok(opKeys.includes('wb'), 'Should have a wb op for warmer');
  });

  it('parseNaturalLanguage parses "brighten and sharpen"', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'brighten and sharpen' });
    const opKeys = Object.keys(result.ops);
    assert.ok(opKeys.length >= 2, 'Should return at least 2 ops');
    assert.ok(result.confidence > 0.7);
  });

  it('parseNaturalLanguage returns empty ops for unknown command', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'do something random' });
    assert.equal(Object.keys(result.ops).length, 0);
    assert.ok(result.confidence <= 0.7);
  });

  it('parseNaturalLanguage handles "increase contrast"', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'increase contrast' });
    const opKeys = Object.keys(result.ops);
    assert.ok(opKeys.length > 0);
    assert.ok(opKeys.includes('tone'), 'Should have a tone op for contrast');
  });

  it('parseNaturalLanguage handles "more saturation"', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'more saturation' });
    assert.ok(Object.keys(result.ops).length > 0);
    assert.ok('saturation' in result.ops);
  });

  it('parseNaturalLanguage handles "darken the image"', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'darken the image' });
    assert.ok(Object.keys(result.ops).length > 0);
    assert.ok('tone' in result.ops);
  });
});
