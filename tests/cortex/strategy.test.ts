import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { migrate } from '../../dist-app/src/db/migrate.js';
import { GoalManager } from '../../dist-app/src/cortex/goals/GoalManager.js';
import { SignalCollector } from '../../dist-app/src/cortex/strategy/SignalCollector.js';
import {
  OpportunityDetector,
  detectFraudSurge,
  detectVerificationBacklog,
  detectDatasetBacklog,
  detectLearningDegradation,
  detectCategoryImbalance,
} from '../../dist-app/src/cortex/strategy/OpportunityDetector.js';
import {
  GoalEvolutionEngine,
  buildFraudSurgeGoal,
} from '../../dist-app/src/cortex/strategy/GoalEvolutionEngine.js';
import {
  GoalPrioritizer,
  scoreUrgency,
  scoreImpact,
  scoreFeasibility,
  scoreAlignment,
} from '../../dist-app/src/cortex/strategy/GoalPrioritizer.js';
import { MissionPlanner } from '../../dist-app/src/cortex/strategy/MissionPlanner.js';
import { StrategyOrchestrator } from '../../dist-app/src/cortex/strategy/StrategyOrchestrator.js';
import { CortexEventBus } from '../../dist-app/src/cortex/runtime/CortexEventBus.js';

const noop = () => {};
const mockLogger = { info: noop, warn: noop, error: noop };

function makeSnapshot(overrides = {}) {
  return {
    collected_at: new Date().toISOString(),
    fraud: { high_risk_scans_recent: 0, avg_risk_score: 0, flagged_creators: 0 },
    assets: { total: 100, unverified_count: 5, unverified_ratio: 0.05, new_recent: 2 },
    goals: { completion_rate_7d: 0.5, stalled_count: 0, pending_count: 0, active_count: 0, category_distribution: {} },
    learning: { recent_avg_score: 80, trend: 5, weakest_category: null },
    licensing: { active: 10, pending_approvals: 0, expiring_soon: 0 },
    datasets: { unpackaged_count: 0, published_ratio: 0.8 },
    ...overrides,
  };
}

// ── SignalCollector ──

describe('SignalCollector', () => {
  let db: any;

  beforeEach(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
  });

  afterEach(() => { db.close(); });

  it('returns zero values on empty DB', () => {
    const collector = new SignalCollector(db);
    const snap = collector.collect();
    assert.ok(snap.collected_at);
    assert.equal(snap.fraud.high_risk_scans_recent, 0);
    assert.equal(snap.assets.total, 0);
    assert.equal(snap.goals.pending_count, 0);
    assert.equal(snap.learning.recent_avg_score, 0);
    assert.equal(snap.licensing.active, 0);
    assert.equal(snap.datasets.unpackaged_count, 0);
  });

  it('counts fraud scans correctly', () => {
    const now = new Date().toISOString();
    const personId = randomUUID();
    const masterId = randomUUID();
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test', ?, ?)`).run(personId, now, now);
    db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, 'Art', 'era-1', 'captured', 'active_circulation', 'hash1', ?, ?)`).run(masterId, personId, now, now);
    for (let i = 0; i < 5; i++) {
      db.prepare(`INSERT INTO fraud_detection_scans (scan_id, master_id, risk_score, confidence, scan_type, status, scanned_at) VALUES (?, ?, ?, 0.95, 'full', 'completed', ?)`).run(randomUUID(), masterId, 0.9, now);
    }
    const snap = new SignalCollector(db).collect();
    assert.equal(snap.fraud.high_risk_scans_recent, 5);
    assert.ok(snap.fraud.avg_risk_score > 0.8);
  });

  it('counts goals correctly', () => {
    const gm = new GoalManager(db);
    gm.create({ title: 'G1', category: 'security_event' });
    gm.create({ title: 'G2', category: 'asset_verification' });
    const snap = new SignalCollector(db).collect();
    assert.equal(snap.goals.pending_count, 2);
  });
});

// ── OpportunityDetector ──

describe('OpportunityDetector', () => {
  it('returns empty for healthy signals', () => {
    const detector = new OpportunityDetector();
    const result = detector.detect(makeSnapshot());
    assert.equal(result.length, 0);
  });

  it('detects fraud surge above threshold', () => {
    const opp = detectFraudSurge(makeSnapshot({
      fraud: { high_risk_scans_recent: 15, avg_risk_score: 0.85, flagged_creators: 3 },
    }), 10);
    assert.ok(opp);
    assert.equal(opp!.type, 'fraud_surge');
    assert.equal(opp!.category, 'security_event');
    assert.equal(opp!.suggested_priority, 'critical');
    assert.ok(opp!.signal_strength > 0 && opp!.signal_strength <= 1);
  });

  it('does not detect fraud below threshold', () => {
    const opp = detectFraudSurge(makeSnapshot({
      fraud: { high_risk_scans_recent: 5, avg_risk_score: 0.5, flagged_creators: 1 },
    }), 10);
    assert.equal(opp, null);
  });

  it('detects verification backlog', () => {
    const opp = detectVerificationBacklog(makeSnapshot({
      assets: { total: 100, unverified_count: 50, unverified_ratio: 0.5, new_recent: 10 },
    }), 0.3);
    assert.ok(opp);
    assert.equal(opp!.type, 'verification_backlog');
  });

  it('detects dataset backlog', () => {
    const opp = detectDatasetBacklog(makeSnapshot({
      datasets: { unpackaged_count: 8, published_ratio: 0.3 },
    }), 3);
    assert.ok(opp);
    assert.equal(opp!.type, 'dataset_backlog');
  });

  it('detects learning degradation (non-zero score below threshold)', () => {
    const opp = detectLearningDegradation(makeSnapshot({
      learning: { recent_avg_score: 30, trend: -10, weakest_category: 'security_event' },
    }), 50);
    assert.ok(opp);
    assert.equal(opp!.type, 'learning_degradation');
  });

  it('does not trigger learning degradation for zero score', () => {
    const opp = detectLearningDegradation(makeSnapshot({
      learning: { recent_avg_score: 0, trend: 0, weakest_category: null },
    }), 50);
    assert.equal(opp, null);
  });

  it('detects category imbalance', () => {
    const opp = detectCategoryImbalance(makeSnapshot({
      goals: { completion_rate_7d: 0.5, stalled_count: 0, pending_count: 5, active_count: 5, category_distribution: { security_event: 8, asset_verification: 2 } },
    }), 0.6);
    assert.ok(opp);
    assert.equal(opp!.type, 'goal_category_imbalance');
    assert.equal(opp!.evidence.dominant_category, 'security_event');
  });

  it('full detector finds multiple opportunities', () => {
    const detector = new OpportunityDetector();
    const snap = makeSnapshot({
      fraud: { high_risk_scans_recent: 20, avg_risk_score: 0.9, flagged_creators: 5 },
      datasets: { unpackaged_count: 10, published_ratio: 0.2 },
    });
    const results = detector.detect(snap);
    assert.ok(results.length >= 2);
    const types = results.map(r => r.type);
    assert.ok(types.includes('fraud_surge'));
    assert.ok(types.includes('dataset_backlog'));
  });
});

// ── GoalEvolutionEngine ──

describe('GoalEvolutionEngine', () => {
  let db: any;
  let gm: GoalManager;

  beforeEach(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    gm = new GoalManager(db);
  });

  afterEach(() => { db.close(); });

  it('creates pending goals from opportunities', () => {
    const engine = new GoalEvolutionEngine(gm);
    const opp = {
      type: 'fraud_surge' as const,
      category: 'security_event',
      suggested_priority: 'critical' as const,
      signal_strength: 0.8,
      evidence: { high_risk_scans: 15, avg_risk_score: 0.9, flagged_creators: 3 },
      detected_at: new Date().toISOString(),
    };
    const result = engine.evolve([opp]);
    assert.equal(result.created.length, 1);
    assert.equal(result.proposals.length, 1);
    assert.equal(result.skipped_duplicates.length, 0);
    const goal = gm.get(result.created[0]);
    assert.ok(goal);
    assert.equal(goal!.status, 'pending');
    assert.equal(goal!.category, 'security_event');
  });

  it('stores strategy_type in context_json', () => {
    const engine = new GoalEvolutionEngine(gm);
    const opp = {
      type: 'dataset_backlog' as const,
      category: 'dataset_packaging',
      suggested_priority: 'medium' as const,
      signal_strength: 0.5,
      evidence: { unpackaged_count: 5, published_ratio: 0.4 },
      detected_at: new Date().toISOString(),
    };
    const result = engine.evolve([opp]);
    const goal = gm.get(result.created[0]);
    const ctx = JSON.parse(goal!.context_json);
    assert.equal(ctx.strategy_type, 'dataset_backlog');
  });

  it('deduplication blocks repeat goals', () => {
    const engine = new GoalEvolutionEngine(gm);
    const opp = {
      type: 'fraud_surge' as const,
      category: 'security_event',
      suggested_priority: 'critical' as const,
      signal_strength: 0.8,
      evidence: { high_risk_scans: 15, avg_risk_score: 0.9, flagged_creators: 3 },
      detected_at: new Date().toISOString(),
    };
    engine.evolve([opp]);
    const result2 = engine.evolve([opp]);
    assert.equal(result2.created.length, 0);
    assert.equal(result2.skipped_duplicates.length, 1);
    assert.equal(result2.skipped_duplicates[0], 'fraud_surge');
  });

  it('buildFraudSurgeGoal returns correct category', () => {
    const input = buildFraudSurgeGoal({
      type: 'fraud_surge',
      category: 'security_event',
      suggested_priority: 'critical',
      signal_strength: 0.9,
      evidence: { high_risk_scans: 20, avg_risk_score: 0.95, flagged_creators: 5 },
      detected_at: new Date().toISOString(),
    });
    assert.equal(input.category, 'security_event');
    assert.equal(input.priority, 'critical');
    assert.ok(input.context!.strategy_type === 'fraud_surge');
  });

  it('handles multiple opportunity types', () => {
    const engine = new GoalEvolutionEngine(gm);
    const opps = [
      { type: 'fraud_surge' as const, category: 'security_event', suggested_priority: 'critical' as const, signal_strength: 0.9, evidence: { high_risk_scans: 20, avg_risk_score: 0.9, flagged_creators: 4 }, detected_at: new Date().toISOString() },
      { type: 'dataset_backlog' as const, category: 'dataset_packaging', suggested_priority: 'medium' as const, signal_strength: 0.5, evidence: { unpackaged_count: 5, published_ratio: 0.3 }, detected_at: new Date().toISOString() },
    ];
    const result = engine.evolve(opps);
    assert.equal(result.created.length, 2);
    assert.equal(result.proposals.length, 2);
  });
});

// ── GoalPrioritizer ──

describe('GoalPrioritizer', () => {
  let db: any;
  let gm: GoalManager;

  beforeEach(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    gm = new GoalManager(db);
  });

  afterEach(() => { db.close(); });

  it('returns empty for empty input', () => {
    const p = new GoalPrioritizer();
    assert.deepEqual(p.prioritize([], [], {}), []);
  });

  it('ranks goals by final_score descending', () => {
    const g1 = gm.create({ title: 'Fraud', category: 'security_event', priority: 'critical', context: { strategy_type: 'fraud_surge', high_risk_scans: 30 } });
    const g2 = gm.create({ title: 'Dataset', category: 'dataset_packaging', priority: 'medium', context: { strategy_type: 'dataset_backlog', unpackaged_count: 4 } });
    const p = new GoalPrioritizer();
    const result = p.prioritize([g1, g2], [], {});
    assert.equal(result.length, 2);
    assert.equal(result[0].rank, 1);
    assert.equal(result[1].rank, 2);
    assert.ok(result[0].final_score >= result[1].final_score);
  });

  it('fraud outranks dataset in urgency', () => {
    const fraud = gm.create({ title: 'F', category: 'security_event', priority: 'critical', context: { strategy_type: 'fraud_surge' } });
    const dataset = gm.create({ title: 'D', category: 'dataset_packaging', priority: 'medium', context: { strategy_type: 'dataset_backlog' } });
    assert.ok(scoreUrgency(fraud) > scoreUrgency(dataset));
  });

  it('factor scores bounded 0-1', () => {
    const g = gm.create({ title: 'T', category: 'security_event', context: { high_risk_scans: 999 } });
    const u = scoreUrgency(g);
    const i = scoreImpact(g);
    const f = scoreFeasibility(g, []);
    const a = scoreAlignment(g, {});
    assert.ok(u >= 0 && u <= 1);
    assert.ok(i >= 0 && i <= 1);
    assert.ok(f >= 0 && f <= 1);
    assert.ok(a >= 0 && a <= 1);
  });

  it('final_score bounded 0-100', () => {
    const g = gm.create({ title: 'T', category: 'security_event', priority: 'critical', context: { strategy_type: 'fraud_surge', high_risk_scans: 100 } });
    const p = new GoalPrioritizer();
    const result = p.prioritize([g], [], {});
    assert.ok(result[0].final_score >= 0 && result[0].final_score <= 100);
  });

  it('feasibility decreases with more same-category active goals', () => {
    const g = gm.create({ title: 'T1', category: 'security_event' });
    const active1 = gm.create({ title: 'A1', category: 'security_event' });
    const active2 = gm.create({ title: 'A2', category: 'security_event' });
    const f0 = scoreFeasibility(g, []);
    const f1 = scoreFeasibility(g, [active1]);
    const f2 = scoreFeasibility(g, [active1, active2]);
    assert.ok(f0 > f1);
    assert.ok(f1 > f2);
  });

  it('alignment favors underserved categories', () => {
    const g = gm.create({ title: 'T', category: 'dataset_packaging' });
    const a1 = scoreAlignment(g, { security_event: 10, dataset_packaging: 0 });
    const a2 = scoreAlignment(g, { security_event: 5, dataset_packaging: 5 });
    assert.ok(a1 > a2);
  });
});

// ── MissionPlanner ──

describe('MissionPlanner', () => {
  let db: any;
  let gm: GoalManager;

  beforeEach(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    gm = new GoalManager(db);
  });

  afterEach(() => { db.close(); });

  it('creates sub-goals with parent_goal_id', () => {
    const parent = gm.create({ title: 'Fraud', category: 'security_event', context: { strategy_type: 'fraud_surge' } });
    const planner = new MissionPlanner(gm);
    const results = planner.plan([{ goal: parent, rank: 1, final_score: 90, factors: { urgency: 1, impact: 0.8, feasibility: 1, alignment: 0.5 } }]);
    assert.equal(results.length, 1);
    assert.ok(results[0].sub_goals_created.length > 0);
    const sub = gm.get(results[0].sub_goals_created[0]);
    assert.ok(sub);
    assert.equal(sub!.parent_goal_id, parent.goal_id);
  });

  it('wires sequential dependencies', () => {
    const parent = gm.create({ title: 'Fraud', category: 'security_event', context: { strategy_type: 'fraud_surge' } });
    const planner = new MissionPlanner(gm);
    const results = planner.plan([{ goal: parent, rank: 1, final_score: 90, factors: { urgency: 1, impact: 0.8, feasibility: 1, alignment: 0.5 } }]);
    assert.ok(results[0].dependencies_wired > 0);
    // Second sub-goal should depend on first
    const deps = gm.getDependencies(results[0].sub_goals_created[1]);
    assert.ok(deps.includes(results[0].sub_goals_created[0]));
  });

  it('respects limit parameter', () => {
    const g1 = gm.create({ title: 'G1', category: 'security_event', context: { strategy_type: 'fraud_surge' } });
    const g2 = gm.create({ title: 'G2', category: 'dataset_packaging', context: { strategy_type: 'dataset_backlog' } });
    const planner = new MissionPlanner(gm);
    const pg = [
      { goal: g1, rank: 1, final_score: 90, factors: { urgency: 1, impact: 0.8, feasibility: 1, alignment: 0.5 } },
      { goal: g2, rank: 2, final_score: 70, factors: { urgency: 0.5, impact: 0.5, feasibility: 1, alignment: 0.5 } },
    ];
    const results = planner.plan(pg, 1);
    assert.equal(results.length, 1);
  });

  it('sub-goals start as pending', () => {
    const parent = gm.create({ title: 'License', category: 'licensing_operation', context: { strategy_type: 'licensing_expiry' } });
    const planner = new MissionPlanner(gm);
    const results = planner.plan([{ goal: parent, rank: 1, final_score: 80, factors: { urgency: 0.8, impact: 0.6, feasibility: 1, alignment: 0.5 } }]);
    for (const subId of results[0].sub_goals_created) {
      const sub = gm.get(subId);
      assert.equal(sub!.status, 'pending');
    }
  });

  it('skips goals without strategy_type', () => {
    const g = gm.create({ title: 'No strategy', category: 'user_request' });
    const planner = new MissionPlanner(gm);
    const results = planner.plan([{ goal: g, rank: 1, final_score: 50, factors: { urgency: 0.5, impact: 0.3, feasibility: 1, alignment: 0.5 } }]);
    assert.equal(results.length, 0);
  });

  it('skips goals that already have sub-goals', () => {
    const parent = gm.create({ title: 'Fraud', category: 'security_event', context: { strategy_type: 'fraud_surge' } });
    gm.create({ title: 'Sub', category: 'security_event', parent_goal_id: parent.goal_id });
    const planner = new MissionPlanner(gm);
    const results = planner.plan([{ goal: parent, rank: 1, final_score: 90, factors: { urgency: 1, impact: 0.8, feasibility: 1, alignment: 0.5 } }]);
    assert.equal(results.length, 0);
  });
});

// ── StrategyOrchestrator ──

describe('StrategyOrchestrator', () => {
  let db: any;
  let gm: GoalManager;
  let orchestrator: StrategyOrchestrator;

  beforeEach(() => {
    process.env.DB_PATH = ':memory:';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    gm = new GoalManager(db);
    orchestrator = new StrategyOrchestrator(db, gm, { logger: mockLogger });
  });

  afterEach(() => {
    orchestrator.stop();
    db.close();
  });

  it('start/stop lifecycle', () => {
    assert.equal(orchestrator.isRunning, false);
    orchestrator.start();
    assert.equal(orchestrator.isRunning, true);
    orchestrator.stop();
    assert.equal(orchestrator.isRunning, false);
  });

  it('start is idempotent', () => {
    orchestrator.start();
    orchestrator.start();
    assert.equal(orchestrator.isRunning, true);
    orchestrator.stop();
  });

  it('run() returns valid result on empty DB', async () => {
    const result = await orchestrator.run();
    assert.ok(result.snapshot);
    assert.ok(Array.isArray(result.opportunities));
    assert.ok(result.evolution);
    assert.ok(Array.isArray(result.prioritized));
    assert.ok(Array.isArray(result.missions));
    assert.ok(result.duration_ms >= 0);
  });

  it('lastResult is populated after run', async () => {
    assert.equal(orchestrator.lastResult, null);
    await orchestrator.run();
    assert.ok(orchestrator.lastResult);
  });

  it('eventBus integration emits strategy:evolved', async () => {
    const eventBus = new CortexEventBus();
    const orch = new StrategyOrchestrator(db, gm, { eventBus, logger: mockLogger });
    const events: any[] = [];
    eventBus.subscribe((e) => events.push(e));
    await orch.run();
    const stratEvents = events.filter((e) => e.type === 'strategy:evolved');
    assert.equal(stratEvents.length, 1);
    assert.equal(typeof stratEvents[0].data.opportunities, 'number');
    orch.stop();
  });

  it('full pipeline with seeded fraud data creates goals', async () => {
    const now = new Date().toISOString();
    const personId = randomUUID();
    const masterId = randomUUID();
    db.prepare(`INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at) VALUES (?, 'artist', 'Test', ?, ?)`).run(personId, now, now);
    db.prepare(`INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at) VALUES (?, ?, 'Art', 'era-1', 'captured', 'active_circulation', 'hash1', ?, ?)`).run(masterId, personId, now, now);
    // Seed > 10 high-risk scans to trigger fraud_surge
    for (let i = 0; i < 15; i++) {
      db.prepare(`INSERT INTO fraud_detection_scans (scan_id, master_id, risk_score, confidence, scan_type, status, scanned_at) VALUES (?, ?, ?, 0.95, 'full', 'completed', ?)`).run(randomUUID(), masterId, 0.9, now);
    }
    const orch = new StrategyOrchestrator(db, gm, {
      logger: mockLogger,
      config: { intervalMs: 999999, missionLimit: 3 },
    });
    const result = await orch.run();
    assert.ok(result.opportunities.length > 0);
    assert.ok(result.evolution.created.length > 0);
    // Verify goal was persisted
    const goal = gm.get(result.evolution.created[0]);
    assert.ok(goal);
    assert.equal(goal!.status, 'pending');
    orch.stop();
  });

  it('full pipeline on empty DB produces no goals', async () => {
    const result = await orchestrator.run();
    assert.equal(result.opportunities.length, 0);
    assert.equal(result.evolution.created.length, 0);
  });
});
