import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { ConversationAgent } from '../../dist-app/src/cortex/agents/conversationAgent.js';

describe('ConversationAgent Intelligence Integration', () => {
  let db: Database.Database;
  const logger = {
    info: () => {},
    warn: () => {},
  };

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');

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
    `);

    db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title) VALUES (?, ?, ?)`).run('ma-1', 'p-1', 'Test Asset');
  });

  after(() => {
    db.close();
  });

  it('works without intelligence modules (backward compat)', async () => {
    const agent = new ConversationAgent(db, logger);
    const result = await agent.handle({
      category: 'user_request',
      sub_category: 'query',
      confidence: 0.9,
      entities: { entity_id: 'ma-1' },
      parameters: { text: 'Tell me about this asset' },
    });
    assert.equal(result.agent, 'conversation');
    assert.equal(result.success, true);
    assert.ok(result.actions.includes('queried_asset_record'));
  });

  it('adds CMS intelligence context for asset_verification intents', async () => {
    const mockCms = {
      batchAnalyze: () => ({ total_sessions: 10, failing_sessions: 3, failures: [] }),
      suggestCorrection: () => ({ suggestions: [{ op: 'white_balance', reason: 'too warm' }], sessionId: 'ma-1' }),
    } as any;

    const agent = new ConversationAgent(db, logger, null, null, null, {
      cmsAutomation: mockCms,
    });

    const result = await agent.handle({
      category: 'asset_verification',
      sub_category: 'quality',
      confidence: 0.85,
      entities: { entity_id: 'ma-1' },
      parameters: { text: 'Check quality of this asset' },
    });

    assert.equal(result.success, true);
    assert.ok(result.actions.includes('cms_intelligence'));
  });

  it('adds licensing intelligence for licensing_operation intents', async () => {
    const mockAdvisor = {
      getPipelineHealth: () => ({ total_deals: 5, total_pipeline_value_cents: 500000, stages: {} }),
      findStalledDeals: () => [],
      scoreDeal: () => null,
    } as any;

    const agent = new ConversationAgent(db, logger, null, null, null, {
      licensingAdvisor: mockAdvisor,
    });

    const result = await agent.handle({
      category: 'licensing_operation',
      sub_category: 'deal',
      confidence: 0.9,
      entities: {},
      parameters: { text: 'How is the licensing pipeline?' },
    });

    assert.equal(result.success, true);
    assert.ok(result.actions.includes('licensing_intelligence'));
  });

  it('adds revenue intelligence for market_analysis intents', async () => {
    const mockRevenue = {
      getPlatformSummary: () => ({
        total_revenue_cents: 1200000,
        transaction_count: 45,
        avg_transaction_cents: 26666,
        top_categories: [],
      }),
      forecastRevenue: () => ({
        trend: 'growing',
        predicted_revenue_cents: 150000,
      }),
      analyzePortfolio: () => ({
        total_assets: 12,
        active_listings: 8,
      }),
    } as any;

    const agent = new ConversationAgent(db, logger, null, null, null, {
      revenueAnalytics: mockRevenue,
    });

    const result = await agent.handle({
      category: 'market_analysis',
      sub_category: 'revenue',
      confidence: 0.88,
      entities: { person_id: 'p-1' },
      parameters: { text: 'Show me revenue analytics' },
    });

    assert.equal(result.success, true);
    assert.ok(result.actions.includes('revenue_intelligence'));
  });

  it('gracefully handles intelligence module errors', async () => {
    const brokenCms = {
      batchAnalyze: () => { throw new Error('DB gone'); },
      suggestCorrection: () => { throw new Error('DB gone'); },
    } as any;

    const agent = new ConversationAgent(db, logger, null, null, null, {
      cmsAutomation: brokenCms,
    });

    const result = await agent.handle({
      category: 'asset_verification',
      sub_category: 'quality',
      confidence: 0.9,
      entities: {},
      parameters: { text: 'Check quality' },
    });

    assert.equal(result.success, true);
    // Should NOT include cms_intelligence since it failed
    assert.ok(!result.actions.includes('cms_intelligence'));
  });

  it('combines multiple intelligence sources', async () => {
    const mockCms = {
      batchAnalyze: () => ({ total_sessions: 5, failing_sessions: 0, failures: [] }),
      suggestCorrection: () => ({ suggestions: [], sessionId: 'test' }),
    } as any;
    const mockRevenue = {
      getPlatformSummary: () => ({
        total_revenue_cents: 100000,
        transaction_count: 10,
        avg_transaction_cents: 10000,
        top_categories: [],
      }),
      forecastRevenue: () => ({ trend: 'stable', predicted_revenue_cents: 100000 }),
      analyzePortfolio: () => ({ total_assets: 5, active_listings: 3 }),
    } as any;

    const agent = new ConversationAgent(db, logger, null, null, null, {
      cmsAutomation: mockCms,
      revenueAnalytics: mockRevenue,
    });

    // This intent matches both cms (asset_verification) category
    const result = await agent.handle({
      category: 'asset_verification',
      sub_category: 'quality',
      confidence: 0.9,
      entities: {},
      parameters: { text: 'Comprehensive asset check' },
    });

    assert.equal(result.success, true);
    assert.ok(result.actions.includes('cms_intelligence'));
  });
});
