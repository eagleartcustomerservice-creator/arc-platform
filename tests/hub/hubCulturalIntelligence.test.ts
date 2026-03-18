import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubCulturalIntelligenceService } from '../../dist-app/src/services/hubCulturalIntelligenceService.js';

describe('HubCulturalIntelligenceService', () => {
  let db: any;
  let service: HubCulturalIntelligenceService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (person_id TEXT PRIMARY KEY, identity_type TEXT NOT NULL DEFAULT 'artist', full_name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS master_assets (master_id TEXT PRIMARY KEY, title TEXT NOT NULL, creator_person_id TEXT NOT NULL, era_id TEXT NOT NULL DEFAULT 'modern', state TEXT NOT NULL DEFAULT 'captured', lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation', fingerprint_hash TEXT NOT NULL DEFAULT 'hash', created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS hub_cultural_scores (master_id TEXT PRIMARY KEY, exhibition_signal REAL NOT NULL DEFAULT 0, quality_signal REAL NOT NULL DEFAULT 0, community_signal REAL NOT NULL DEFAULT 0, institutional_signal REAL NOT NULL DEFAULT 0, market_signal REAL NOT NULL DEFAULT 0, overall_cultural_score REAL NOT NULL DEFAULT 0, computed_at TEXT NOT NULL DEFAULT (datetime('now')));
      CREATE TABLE IF NOT EXISTS hub_cultural_trends (trend_id TEXT PRIMARY KEY, dimension TEXT NOT NULL CHECK(dimension IN ('exhibition','quality','community','institutional','market','overall')), period TEXT NOT NULL CHECK(period IN ('daily','weekly','monthly')), period_start TEXT NOT NULL, avg_score REAL NOT NULL DEFAULT 0, top_master_id TEXT, top_score REAL, asset_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(dimension, period, period_start));
      CREATE TABLE IF NOT EXISTS hub_cultural_insights (insight_id TEXT PRIMARY KEY, insight_type TEXT NOT NULL CHECK(insight_type IN ('rising_star','declining','breakout','sleeper','institutional_darling','community_favorite')), master_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT, confidence REAL NOT NULL DEFAULT 0.5, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    `);
    service = new HubCulturalIntelligenceService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of ['hub_cultural_insights','hub_cultural_trends','hub_cultural_scores','master_assets','people']) {
      db.exec(`DELETE FROM ${t}`);
    }
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('p1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Sunset', 'p1', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m2', 'Dawn', 'p1', 'h2');
  });

  it('records trend snapshots', () => {
    db.prepare('INSERT INTO hub_cultural_scores (master_id, overall_cultural_score, exhibition_signal, quality_signal, community_signal, institutional_signal, market_signal) VALUES (?, ?, ?, ?, ?, ?, ?)').run('m1', 50, 20, 15, 5, 5, 5);
    const trend = service.recordTrend('overall', 'daily', '2026-03-10') as any;
    assert.ok(trend);
    assert.equal(trend.dimension, 'overall');
    assert.equal(trend.period, 'daily');
    assert.equal(trend.asset_count, 1);
    assert.ok(trend.avg_score > 0);
  });

  it('retrieves trend history', () => {
    db.prepare('INSERT INTO hub_cultural_scores (master_id, overall_cultural_score, exhibition_signal, quality_signal, community_signal, institutional_signal, market_signal) VALUES (?, ?, ?, ?, ?, ?, ?)').run('m1', 50, 20, 15, 5, 5, 5);
    service.recordTrend('overall', 'daily', '2026-03-09');
    service.recordTrend('overall', 'daily', '2026-03-10');
    const trends = service.getTrends('overall', 'daily');
    assert.equal(trends.length, 2);
  });

  it('generates insights for high-signal assets', () => {
    db.prepare('INSERT INTO hub_cultural_scores (master_id, overall_cultural_score, exhibition_signal, quality_signal, community_signal, institutional_signal, market_signal) VALUES (?, ?, ?, ?, ?, ?, ?)').run('m1', 50, 10, 10, 15, 20, 3);
    const insights = service.generateInsights();
    assert.ok(insights.length > 0);
    const types = insights.map((i: any) => i.insight_type);
    assert.ok(types.includes('rising_star') || types.includes('community_favorite'));
  });

  it('gets insights by asset', () => {
    db.prepare('INSERT INTO hub_cultural_scores (master_id, overall_cultural_score, exhibition_signal, quality_signal, community_signal, institutional_signal, market_signal) VALUES (?, ?, ?, ?, ?, ?, ?)').run('m1', 50, 10, 10, 15, 20, 3);
    service.generateInsights();
    const insights = service.getInsightsForAsset('m1');
    assert.ok(insights.length > 0);
  });

  it('compares multiple assets', () => {
    db.prepare('INSERT INTO hub_cultural_scores (master_id, overall_cultural_score, exhibition_signal, quality_signal, community_signal, institutional_signal, market_signal) VALUES (?, ?, ?, ?, ?, ?, ?)').run('m1', 50, 20, 15, 5, 5, 5);
    db.prepare('INSERT INTO hub_cultural_scores (master_id, overall_cultural_score, exhibition_signal, quality_signal, community_signal, institutional_signal, market_signal) VALUES (?, ?, ?, ?, ?, ?, ?)').run('m2', 30, 10, 10, 5, 3, 2);
    const comparison = service.compareAssets(['m1', 'm2']);
    assert.equal(comparison.length, 2);
    assert.equal((comparison[0] as any).master_id, 'm1'); // Higher score first
  });

  it('returns empty comparison for no ids', () => {
    assert.deepEqual(service.compareAssets([]), []);
  });

  it('returns intelligence stats', () => {
    db.prepare('INSERT INTO hub_cultural_scores (master_id, overall_cultural_score, exhibition_signal, quality_signal, community_signal, institutional_signal, market_signal) VALUES (?, ?, ?, ?, ?, ?, ?)').run('m1', 50, 20, 15, 5, 5, 5);
    service.recordTrend('overall', 'daily', '2026-03-10');
    service.generateInsights();
    const stats = service.getIntelligenceStats();
    assert.equal(stats.scored_assets, 1);
    assert.ok(stats.trend_snapshots >= 1);
    assert.ok(stats.avg_cultural_score > 0);
  });
});
