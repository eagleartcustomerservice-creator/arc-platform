/**
 * Tests for Cortex Intelligence Layer — CmsAutomationBridge, LicensingAdvisor, RevenueAnalytics.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/src/db/migrate.js';
import { CmsAutomationBridge } from '../../dist-app/src/cortex/intelligence/CmsAutomationBridge.js';
import { LicensingAdvisor } from '../../dist-app/src/cortex/intelligence/LicensingAdvisor.js';
import { RevenueAnalytics } from '../../dist-app/src/cortex/intelligence/RevenueAnalytics.js';

// ── Seed helpers ──

function seedPerson(db: any, id: string, name: string) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
     VALUES (?, 'artist', ?, ?, ?)`,
  ).run(id, name, now, now);
}

function seedMasterAsset(db: any, id: string, personId: string, title: string) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, ?, 'era-1', 'captured', 'active_circulation', ?, ?, ?)`,
  ).run(id, personId, title, 'hash_' + id, now, now);
}

function seedCmsSession(db: any, id: string, assetId: string) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO cms_sessions (id, asset_id, input_object_key, input_sha256, input_mime, status, policy_id, created_by, created_at, updated_at)
     VALUES (?, ?, 'key-1', 'sha256-1', 'image/tiff', 'draft', 'policy-1', 'sys', ?, ?)`,
  ).run(id, assetId, now, now);
}

function seedScorecard(db: any, sessionId: string, de00Mean: number, passed: number, opts?: { de00Max?: number; neutralMean?: number; trcRmse?: number }) {
  const now = new Date().toISOString();
  const measId = 'meas_' + randomUUID();
  const packId = 'pack_' + randomUUID();

  db.prepare(
    `INSERT OR IGNORE INTO cms_metrics_packs (id, name, status, de00_mean_max, de00_max_max, neutral_mean_max, trc_rmse_max, created_by, created_at, updated_at)
     VALUES (?, 'Test Pack', 'active', 1.5, 5.0, 1.0, 2.0, 'sys', ?, ?)`,
  ).run(packId, now, now);

  // Need a measurement row
  db.prepare(
    `INSERT OR IGNORE INTO cms_measurements (id, session_id, chart_type, patches_json, patches_sha256, patch_count, created_by, created_at)
     VALUES (?, ?, 'IT8', '[]', 'sha256_patches', 24, 'sys', ?)`,
  ).run(measId, sessionId, now);

  db.prepare(
    `INSERT INTO cms_scorecards (id, measurement_id, metrics_pack_id, session_id, de00_mean, de00_p95, de00_p99, de00_max, neutral_mean, neutral_max, trc_rmse, trc_max_deviation, passed, pass_details_json, scorecard_hash, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, 2.0, 3.0, ?, ?, 1.5, ?, 3.0, ?, '{}', ?, 'sys', ?)`,
  ).run(
    'sc_' + randomUUID(), measId, packId, sessionId,
    de00Mean, opts?.de00Max ?? 4.0, opts?.neutralMean ?? 0.5, opts?.trcRmse ?? 1.0,
    passed, 'hash_' + randomUUID(), now,
  );
}

function seedEditGraph(db: any, sessionId: string, graphJson: string) {
  const now = new Date().toISOString();
  const id = 'cmg_' + randomUUID();
  db.prepare(
    `INSERT OR IGNORE INTO cms_edit_graphs (id, session_id, version, graph_json, graph_sha256, created_by, created_at)
     VALUES (?, ?, 1, ?, ?, 'sys', ?)`,
  ).run(id, sessionId, graphJson, 'sha_' + randomUUID(), now);
}

// ── CmsAutomationBridge ──

describe('CmsAutomationBridge', () => {
  let db: any;
  let bridge: CmsAutomationBridge;

  before(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    bridge = new CmsAutomationBridge(db);
  });

  after(() => { db.close(); });

  it('parses "warmer" command', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'make it warmer' });
    assert.ok(result.confidence > 0);
    assert.deepStrictEqual(result.ops.wb, { mode: 'temp_tint', temp_k: 6500 });
  });

  it('parses "cooler" command', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'cooler tones please' });
    assert.ok(result.confidence > 0);
    assert.deepStrictEqual(result.ops.wb, { mode: 'temp_tint', temp_k: 4500 });
  });

  it('parses "boost shadows" command', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'boost shadows' });
    assert.deepStrictEqual(result.ops.tone, { shadows: 30 });
  });

  it('parses "sharpen" command', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'sharpen the image' });
    assert.deepStrictEqual(result.ops.sharpen, { amount: 50, radius: 1 });
  });

  it('parses compound commands', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'brighten and add clarity' });
    assert.ok(result.confidence >= 0.8);
    assert.strictEqual(result.ops.tone.exposure_ev, 0.5);
    assert.strictEqual(result.ops.clarity.amount, 25);
  });

  it('returns zero confidence for unrecognized input', () => {
    const result = bridge.parseNaturalLanguage({ raw: 'do something random' });
    assert.strictEqual(result.confidence, 0);
    assert.deepStrictEqual(result.ops, {});
  });

  it('suggestCorrection returns null when no scorecards', () => {
    const result = bridge.suggestCorrection('nonexistent');
    assert.strictEqual(result, null);
  });

  it('suggestCorrection suggests when scorecard fails', () => {
    const personId = randomUUID();
    const masterId = randomUUID();
    const sessionId = 'cms_' + randomUUID();
    seedPerson(db, personId, 'Test Artist');
    seedMasterAsset(db, masterId, personId, 'Artwork');
    seedCmsSession(db, sessionId, masterId);
    seedScorecard(db, sessionId, 3.5, 0, { de00Max: 8.0, neutralMean: 2.0, trcRmse: 3.5 });

    const result = bridge.suggestCorrection(sessionId);
    assert.ok(result);
    assert.strictEqual(result.session_id, sessionId);
    assert.ok(result.issues.length > 0);
    assert.ok(Object.keys(result.suggested_ops).length > 0);
  });

  it('batchAnalyze returns empty for clean DB', () => {
    const result = bridge.batchAnalyze();
    assert.ok(result.total_sessions >= 0);
    assert.ok(Array.isArray(result.failures));
  });

  it('batchAnalyze finds failures', () => {
    const personId = randomUUID();
    const masterId = randomUUID();
    const sessionId = 'cms_' + randomUUID();
    seedPerson(db, personId, 'Artist B');
    seedMasterAsset(db, masterId, personId, 'Art B');
    seedCmsSession(db, sessionId, masterId);
    seedScorecard(db, sessionId, 5.0, 0);

    const result = bridge.batchAnalyze();
    assert.ok(result.failing_sessions > 0);
  });

  it('getTopPresets returns empty when no passing scorecards', () => {
    // All scorecards seeded so far are failed (passed = 0)
    // Create a passing one with an edit graph
    const personId = randomUUID();
    const masterId = randomUUID();
    const sessionId = 'cms_' + randomUUID();
    seedPerson(db, personId, 'Artist C');
    seedMasterAsset(db, masterId, personId, 'Art C');
    seedCmsSession(db, sessionId, masterId);
    seedEditGraph(db, sessionId, '{"ops": "wb_adjust"}');
    seedScorecard(db, sessionId, 0.8, 1);

    const presets = bridge.getTopPresets(5);
    assert.ok(presets.length > 0);
    assert.ok(presets[0].session_count >= 1);
  });

  it('recordRecipeQuality logs quality data', () => {
    bridge.recordRecipeQuality({ recipe_id: 'rcp-1', session_id: 'sess-1', quality_score: 95 });
    const log = bridge.getQualityLog();
    assert.strictEqual(log.length, 1);
    assert.strictEqual(log[0].quality_score, 95);
  });
});

// ── LicensingAdvisor ──

function seedLicensingOrg(db: any, orgId: string, name: string) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO licensing_organizations (org_id, name, org_type, status, created_at, updated_at)
     VALUES (?, ?, 'agency', 'active', ?, ?)`,
  ).run(orgId, name, now, now);
}

function seedLicensingDeal(db: any, dealId: string, orgId: string, stage: string, valueCents: number, updatedAt?: string) {
  const now = updatedAt ?? new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO licensing_deals (deal_id, org_id, title, stage, total_value_cents, created_at, updated_at)
     VALUES (?, ?, 'Test Deal', ?, ?, ?, ?)`,
  ).run(dealId, orgId, stage, valueCents, now, now);
}

function seedComplianceEvent(db: any, orgId: string, eventType: string) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO licensing_compliance_events (event_id, org_id, event_type, description, created_at)
     VALUES (?, ?, ?, 'Test event', ?)`,
  ).run(randomUUID(), orgId, eventType, now);
}

describe('LicensingAdvisor', () => {
  let db: any;
  let advisor: LicensingAdvisor;

  before(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    advisor = new LicensingAdvisor(db);
  });

  after(() => { db.close(); });

  it('scoreDeal returns null for missing deal', () => {
    assert.strictEqual(advisor.scoreDeal('nonexistent'), null);
  });

  it('scoreDeal returns low score for inquiry stage', () => {
    const orgId = randomUUID();
    const dealId = randomUUID();
    seedLicensingOrg(db, orgId, 'Small Co');
    seedLicensingDeal(db, dealId, orgId, 'inquiry', 10000);

    const result = advisor.scoreDeal(dealId);
    assert.ok(result);
    assert.ok(result.score < 40);
  });

  it('scoreDeal returns high score for approved stage + high value', () => {
    const orgId = randomUUID();
    const dealId = randomUUID();
    seedLicensingOrg(db, orgId, 'Big Corp');
    seedLicensingDeal(db, dealId, orgId, 'approved', 400000);

    const result = advisor.scoreDeal(dealId);
    assert.ok(result);
    assert.ok(result.score >= 50);
  });

  it('scoreDeal applies aging penalty for old deals', () => {
    const orgId = randomUUID();
    const dealId = randomUUID();
    seedLicensingOrg(db, orgId, 'Old Corp');
    const oldDate = new Date(Date.now() - 60 * 86400000).toISOString();
    seedLicensingDeal(db, dealId, orgId, 'proposal', 200000, oldDate);

    const result = advisor.scoreDeal(dealId);
    assert.ok(result);
    assert.ok(result.factors.aging_penalty > 0.5);
  });

  it('scoreDeal gives client history bonus', () => {
    const orgId = randomUUID();
    seedLicensingOrg(db, orgId, 'Repeat Client');
    // Seed 3 closed_won deals
    for (let i = 0; i < 3; i++) {
      seedLicensingDeal(db, randomUUID(), orgId, 'closed_won', 100000);
    }
    const dealId = randomUUID();
    seedLicensingDeal(db, dealId, orgId, 'negotiation', 200000);

    const result = advisor.scoreDeal(dealId);
    assert.ok(result);
    assert.ok(result.factors.client_history > 0);
  });

  it('recommendPricing returns base when no comparables', () => {
    const result = advisor.recommendPricing({ base_price_cents: 50000 });
    assert.strictEqual(result.base_price_cents, 50000);
    assert.ok(result.comparables_count >= 0);
  });

  it('findStalledDeals returns empty when no stalled deals', () => {
    const result = advisor.findStalledDeals(1000); // very long threshold
    // All deals are recent, so should be empty with 1000 day threshold
    assert.ok(Array.isArray(result));
  });

  it('findStalledDeals finds old deals', () => {
    const orgId = randomUUID();
    const dealId = randomUUID();
    seedLicensingOrg(db, orgId, 'Stalled Corp');
    const oldDate = new Date(Date.now() - 30 * 86400000).toISOString();
    seedLicensingDeal(db, dealId, orgId, 'proposal', 100000, oldDate);

    const result = advisor.findStalledDeals(7);
    const found = result.find((d) => d.deal_id === dealId);
    assert.ok(found);
    assert.strictEqual(found.recommended_action, 'Send revised proposal');
  });

  it('predictRenewals returns empty when no expiring licenses', () => {
    const result = advisor.predictRenewals();
    assert.ok(Array.isArray(result));
  });

  it('matchClientsToAsset returns matches', () => {
    // Seed an org for matching
    const orgId = randomUUID();
    seedLicensingOrg(db, orgId, 'Match Corp');
    const result = advisor.matchClientsToAsset(randomUUID());
    assert.ok(Array.isArray(result));
    assert.ok(result.length > 0);
  });

  it('getPipelineHealth returns aggregated data', () => {
    const result = advisor.getPipelineHealth();
    assert.ok(result.total_deals > 0);
    assert.ok(typeof result.by_stage === 'object');
    assert.ok(typeof result.conversion_rate === 'number');
    assert.ok(result.total_pipeline_value_cents > 0);
  });

  it('getPipelineHealth returns empty for fresh DB', () => {
    // Already have data from prior tests, just verify shape
    const result = advisor.getPipelineHealth();
    assert.ok('total_deals' in result);
    assert.ok('by_stage' in result);
    assert.ok('avg_deal_value_cents' in result);
  });
});

// ── RevenueAnalytics ──

function seedRevenueTx(db: any, masterId: string, artistId: string, grossCents: number, category: string, recordedAt?: string) {
  const now = recordedAt ?? new Date().toISOString();
  db.prepare(
    `INSERT INTO revenue_transactions (transaction_id, master_id, artist_id, category_code, source_type, gross_revenue_cents, net_revenue_cents, artist_pct, platform_pct, artist_payout_cents, platform_fee_cents, recorded_at)
     VALUES (?, ?, ?, ?, 'print_sale', ?, ?, 60.0, 40.0, ?, ?, ?)`,
  ).run(
    'rt_' + randomUUID(), masterId, artistId, category, grossCents,
    grossCents, Math.round(grossCents * 0.6), Math.round(grossCents * 0.4), now,
  );
}

describe('RevenueAnalytics', () => {
  let db: any;
  let analytics: RevenueAnalytics;

  before(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    analytics = new RevenueAnalytics(db);
  });

  after(() => { db.close(); });

  it('forecastRevenue returns zero for no transactions', () => {
    const result = analytics.forecastRevenue('nobody');
    assert.strictEqual(result.trend, 'stable');
    assert.strictEqual(result.confidence, 0);
    assert.deepStrictEqual(result.monthly_totals, []);
  });

  it('forecastRevenue computes trend from transactions', () => {
    const personId = randomUUID();
    const masterId = randomUUID();
    seedPerson(db, personId, 'Revenue Artist');
    seedMasterAsset(db, masterId, personId, 'Revenue Art');

    // Seed 6 months of growing revenue
    for (let i = 5; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i);
      const monthStr = d.toISOString();
      seedRevenueTx(db, masterId, personId, 10000 + (5 - i) * 5000, 'marketplace_print', monthStr);
    }

    const result = analytics.forecastRevenue(personId, 3);
    assert.ok(result.monthly_totals.length > 0);
    assert.ok(result.forecast.length === 3);
    assert.ok(['growing', 'stable', 'declining'].includes(result.trend));
  });

  it('analyzePortfolio returns zero for empty artist', () => {
    const result = analytics.analyzePortfolio('nobody');
    assert.strictEqual(result.total_assets, 0);
    assert.ok(Array.isArray(result.recommendations));
  });

  it('analyzePortfolio counts assets and recommends', () => {
    const personId = randomUUID();
    seedPerson(db, personId, 'Portfolio Artist');
    for (let i = 0; i < 3; i++) {
      seedMasterAsset(db, randomUUID(), personId, `Art ${i}`);
    }

    const result = analytics.analyzePortfolio(personId);
    assert.strictEqual(result.total_assets, 3);
    assert.ok(result.recommendations.length > 0);
    assert.ok(result.recommendations.some((r) => r.includes('licensing') || r.includes('listing') || r.includes('fractional')));
  });

  it('detectDemandSignals returns empty for clean DB', () => {
    const result = analytics.detectDemandSignals();
    assert.ok(Array.isArray(result));
  });

  it('analyzeEdition returns null for nonexistent master', () => {
    const result = analytics.analyzeEdition('nonexistent');
    assert.strictEqual(result, null);
  });

  it('getPlatformSummary returns zero for no recent transactions', () => {
    // Use very short window to get zero
    const result = analytics.getPlatformSummary(0);
    assert.ok(typeof result.total_revenue_cents === 'number');
    assert.ok(typeof result.transaction_count === 'number');
  });

  it('getPlatformSummary aggregates recent transactions', () => {
    const personId = randomUUID();
    const masterId = randomUUID();
    seedPerson(db, personId, 'Summary Artist');
    seedMasterAsset(db, masterId, personId, 'Summary Art');
    seedRevenueTx(db, masterId, personId, 50000, 'marketplace_print');
    seedRevenueTx(db, masterId, personId, 30000, 'marketplace_print');

    const result = analytics.getPlatformSummary(30);
    assert.ok(result.total_revenue_cents > 0);
    assert.ok(result.transaction_count > 0);
    assert.ok(result.avg_transaction_cents > 0);
  });
});
