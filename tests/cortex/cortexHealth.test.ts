import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { CortexHealthService } from '../../dist-app/src/cortex/services/CortexHealthService.js';
import { CortexSubsystemStatusService } from '../../dist-app/src/cortex/services/CortexSubsystemStatusService.js';

describe('CortexHealthService', () => {
  let db: any;
  let health: CortexHealthService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');

    db.exec(`
      CREATE TABLE domain_event (
        event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, event_version TEXT DEFAULT '1.0',
        occurred_at TEXT NOT NULL, ingested_at TEXT NOT NULL, aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL, actor_id TEXT, actor_type TEXT, event_data TEXT NOT NULL DEFAULT '{}',
        correlation_id TEXT, causation_id TEXT, metadata TEXT, partition_key TEXT NOT NULL,
        CHECK (json_valid(event_data))
      );
      CREATE TABLE cortex_goals (
        goal_id TEXT PRIMARY KEY, parent_goal_id TEXT, title TEXT, description TEXT,
        category TEXT, priority TEXT DEFAULT 'medium', status TEXT DEFAULT 'pending',
        origin_event TEXT, origin_intent TEXT, assigned_agent TEXT, plan_id TEXT,
        supervision_id TEXT, progress_pct INTEGER DEFAULT 0, deadline_at TEXT,
        started_at TEXT, completed_at TEXT, context_json TEXT DEFAULT '{}',
        result_json TEXT, created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_agent_state (
        agent_id TEXT PRIMARY KEY, agent_type TEXT, status TEXT DEFAULT 'idle', updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_agent_events (
        event_id TEXT PRIMARY KEY, agent_id TEXT, event_type TEXT, created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_agent_coordination (
        coord_id TEXT PRIMARY KEY, created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_operational_memory (entry_id TEXT PRIMARY KEY, data TEXT DEFAULT '{}', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cortex_asset_memory (entry_id TEXT PRIMARY KEY, data TEXT DEFAULT '{}', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cortex_governance_memory (entry_id TEXT PRIMARY KEY, data TEXT DEFAULT '{}', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cortex_market_intelligence (entry_id TEXT PRIMARY KEY, data TEXT DEFAULT '{}', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cortex_memory_short (entry_id TEXT PRIMARY KEY, data TEXT DEFAULT '{}', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cortex_memory_long (entry_id TEXT PRIMARY KEY, data TEXT DEFAULT '{}', created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cortex_policy_decisions (
        decision_id TEXT PRIMARY KEY, effect TEXT DEFAULT 'allow', created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_policy_rules (
        rule_id TEXT PRIMARY KEY, enabled INTEGER DEFAULT 1, created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_audit_log (log_id TEXT PRIMARY KEY, created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cortex_execution_experiences (
        exp_id TEXT PRIMARY KEY, success INTEGER DEFAULT 1, strategy_variant TEXT,
        recorded_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_strategy_performance (
        variant_id TEXT PRIMARY KEY, avg_success_rate REAL DEFAULT 0, updated_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_execution_plans (
        plan_id TEXT PRIMARY KEY, status TEXT DEFAULT 'pending', completed_at TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_workflow_executions (
        wf_id TEXT PRIMARY KEY, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_execution_queue (
        job_id TEXT PRIMARY KEY, status TEXT DEFAULT 'pending', created_at TEXT DEFAULT (datetime('now'))
      );
    `);

    health = new CortexHealthService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of [
      'domain_event', 'cortex_goals', 'cortex_agent_state', 'cortex_agent_events',
      'cortex_agent_coordination', 'cortex_operational_memory', 'cortex_asset_memory',
      'cortex_governance_memory', 'cortex_market_intelligence', 'cortex_memory_short',
      'cortex_memory_long', 'cortex_policy_decisions', 'cortex_policy_rules',
      'cortex_audit_log', 'cortex_execution_experiences', 'cortex_strategy_performance',
      'cortex_execution_plans', 'cortex_workflow_executions', 'cortex_execution_queue',
    ]) {
      db.exec(`DELETE FROM ${t}`);
    }
  });

  it('returns healthy status when empty', () => {
    const h = health.getHealth();
    assert.equal(h.status, 'healthy');
    assert.ok(h.timestamp);
    assert.equal(h.execution.active_executions, 0);
    assert.equal(h.goals.total, 0);
    assert.equal(h.agents.total_agents, 0);
  });

  it('aggregates goal stats', () => {
    const now = new Date().toISOString();
    db.prepare('INSERT INTO cortex_goals (goal_id, title, category, status, priority, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run('g1', 'G1', 'ops', 'in_progress', 'high', now);
    db.prepare('INSERT INTO cortex_goals (goal_id, title, category, status, priority, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run('g2', 'G2', 'ops', 'completed', 'medium', now);
    db.prepare('INSERT INTO cortex_goals (goal_id, title, category, status, priority, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run('g3', 'G3', 'ops', 'failed', 'low', now);

    const goals = health.getGoalHealth();
    assert.equal(goals.total, 3);
    assert.equal(goals.in_progress, 1);
    assert.equal(goals.completed, 1);
    assert.equal(goals.failed, 1);
    assert.equal(goals.by_priority.high, 1);
  });

  it('aggregates agent stats', () => {
    db.prepare('INSERT INTO cortex_agent_state (agent_id, status) VALUES (?, ?)').run('a1', 'active');
    db.prepare('INSERT INTO cortex_agent_state (agent_id, status) VALUES (?, ?)').run('a2', 'idle');
    db.prepare('INSERT INTO cortex_agent_events (event_id, agent_id, event_type) VALUES (?, ?, ?)').run('ev1', 'a1', 'dispatched');

    const agents = health.getAgentHealth();
    assert.equal(agents.total_agents, 2);
    assert.equal(agents.active_agents, 1);
    assert.equal(agents.idle_agents, 1);
    assert.equal(agents.total_dispatches, 1);
  });

  it('aggregates memory stats', () => {
    db.prepare('INSERT INTO cortex_operational_memory (entry_id) VALUES (?)').run('om1');
    db.prepare('INSERT INTO cortex_operational_memory (entry_id) VALUES (?)').run('om2');
    db.prepare('INSERT INTO cortex_asset_memory (entry_id) VALUES (?)').run('am1');
    db.prepare('INSERT INTO cortex_memory_short (entry_id) VALUES (?)').run('sm1');

    const mem = health.getMemoryHealth();
    assert.equal(mem.operational_entries, 2);
    assert.equal(mem.asset_entries, 1);
    assert.equal(mem.short_term, 1);
  });

  it('aggregates governance stats', () => {
    db.prepare('INSERT INTO cortex_policy_decisions (decision_id, effect) VALUES (?, ?)').run('d1', 'allow');
    db.prepare('INSERT INTO cortex_policy_decisions (decision_id, effect) VALUES (?, ?)').run('d2', 'deny');
    db.prepare('INSERT INTO cortex_policy_rules (rule_id, enabled) VALUES (?, ?)').run('r1', 1);
    db.prepare('INSERT INTO cortex_policy_rules (rule_id, enabled) VALUES (?, ?)').run('r2', 0);
    db.prepare('INSERT INTO cortex_audit_log (log_id) VALUES (?)').run('al1');

    const gov = health.getGovernanceHealth();
    assert.equal(gov.total_decisions, 2);
    assert.equal(gov.allow_decisions, 1);
    assert.equal(gov.deny_decisions, 1);
    assert.equal(gov.active_rules, 1);
    assert.equal(gov.audit_entries, 1);
  });

  it('aggregates learning stats', () => {
    db.prepare('INSERT INTO cortex_execution_experiences (exp_id, success, recorded_at) VALUES (?, ?, ?)').run('e1', 1, new Date().toISOString());
    db.prepare('INSERT INTO cortex_execution_experiences (exp_id, success, recorded_at) VALUES (?, ?, ?)').run('e2', 0, new Date().toISOString());
    db.prepare('INSERT INTO cortex_strategy_performance (variant_id, avg_success_rate) VALUES (?, ?)').run('v1', 85);

    const learn = health.getLearningHealth();
    assert.equal(learn.total_experiences, 2);
    assert.equal(learn.recent_experiences_24h, 2);
    assert.equal(learn.strategy_variants, 1);
    assert.equal(learn.avg_success_rate, 50);
  });

  it('returns degraded when failure rate > 20%', () => {
    const now = new Date().toISOString();
    for (let i = 0; i < 8; i++) {
      db.prepare('INSERT INTO cortex_execution_plans (plan_id, status, created_at) VALUES (?, ?, ?)').run(`p${i}`, 'completed', now);
    }
    for (let i = 0; i < 3; i++) {
      db.prepare('INSERT INTO cortex_execution_plans (plan_id, status, created_at) VALUES (?, ?, ?)').run(`f${i}`, 'failed', now);
    }
    const h = health.getHealth();
    assert.equal(h.status, 'degraded');
  });
});

describe('CortexSubsystemStatusService', () => {
  let db: any;
  let service: CortexSubsystemStatusService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');

    db.exec(`
      CREATE TABLE cortex_operational_memory (entry_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_asset_memory (entry_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_memory_short (entry_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_memory_long (entry_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_goals (
        goal_id TEXT PRIMARY KEY, title TEXT, category TEXT, status TEXT DEFAULT 'pending',
        priority TEXT DEFAULT 'medium', updated_at TEXT DEFAULT (datetime('now')),
        deadline_at TEXT, started_at TEXT, completed_at TEXT,
        parent_goal_id TEXT, origin_event TEXT, origin_intent TEXT,
        assigned_agent TEXT, plan_id TEXT, supervision_id TEXT, progress_pct INTEGER DEFAULT 0,
        description TEXT, context_json TEXT DEFAULT '{}', result_json TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      CREATE TABLE cortex_agent_state (agent_id TEXT PRIMARY KEY, status TEXT DEFAULT 'idle');
      CREATE TABLE cortex_agent_events (event_id TEXT PRIMARY KEY, event_type TEXT);
      CREATE TABLE cortex_agent_coordination (coord_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_execution_queue (job_id TEXT PRIMARY KEY, status TEXT DEFAULT 'pending');
      CREATE TABLE cortex_identity_graph (node_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_authenticity_claims (claim_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_semantic_embeddings (embed_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_strategy_performance (variant_id TEXT PRIMARY KEY, avg_success_rate REAL DEFAULT 0, updated_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cortex_execution_experiences (exp_id TEXT PRIMARY KEY, success INTEGER DEFAULT 1, recorded_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cortex_intents (intent_id TEXT PRIMARY KEY, created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cortex_workflow_executions (wf_id TEXT PRIMARY KEY, status TEXT DEFAULT 'pending');
      CREATE TABLE cortex_execution_plans (plan_id TEXT PRIMARY KEY, created_at TEXT DEFAULT (datetime('now')));
      CREATE TABLE cortex_policy_decisions (decision_id TEXT PRIMARY KEY, effect TEXT DEFAULT 'allow');
      CREATE TABLE cortex_policy_rules (rule_id TEXT PRIMARY KEY, enabled INTEGER DEFAULT 1);
      CREATE TABLE cortex_audit_log (log_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_proof_packets (packet_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_chain_records (record_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_market_intelligence (entry_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_perception_results (result_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_tool_invocations (invocation_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_traces (trace_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_runs (run_id TEXT PRIMARY KEY);
      CREATE TABLE cortex_receipts (receipt_id TEXT PRIMARY KEY);
    `);

    service = new CortexSubsystemStatusService(db);
  });

  after(() => db.close());

  it('returns null for unknown subsystem', () => {
    assert.equal(service.getStatus('nonexistent'), null);
  });

  it('returns status for all 16 subsystems', () => {
    const all = service.getAllStatuses();
    assert.equal(all.length, 16);
    const slugs = all.map(s => s.slug);
    assert.ok(slugs.includes('memory'));
    assert.ok(slugs.includes('goals'));
    assert.ok(slugs.includes('agents'));
    assert.ok(slugs.includes('tasks'));
    assert.ok(slugs.includes('knowledge'));
    assert.ok(slugs.includes('strategy'));
    assert.ok(slugs.includes('learning'));
    assert.ok(slugs.includes('intent'));
    assert.ok(slugs.includes('orchestration'));
    assert.ok(slugs.includes('world-model'));
    assert.ok(slugs.includes('planning'));
    assert.ok(slugs.includes('governance'));
    assert.ok(slugs.includes('audit'));
    assert.ok(slugs.includes('simulation'));
    assert.ok(slugs.includes('tools'));
    assert.ok(slugs.includes('runtime'));
  });

  it('each subsystem has 4 stat cards', () => {
    const all = service.getAllStatuses();
    for (const s of all) {
      assert.equal(s.stats.length, 4, `${s.slug} should have 4 stats`);
    }
  });

  it('goals subsystem reflects active goals', () => {
    db.prepare('INSERT INTO cortex_goals (goal_id, title, category, status, updated_at) VALUES (?, ?, ?, ?, ?)').run('g1', 'Test', 'ops', 'in_progress', new Date().toISOString());
    const status = service.getStatus('goals')!;
    assert.equal(status.status, 'active');
    assert.equal(status.stats[1].value, 1); // Active = 1
  });

  it('agents subsystem reflects agent states', () => {
    db.prepare('INSERT INTO cortex_agent_state (agent_id, status) VALUES (?, ?)').run('a1', 'active');
    db.prepare('INSERT INTO cortex_agent_state (agent_id, status) VALUES (?, ?)').run('a2', 'idle');
    const status = service.getStatus('agents')!;
    assert.equal(status.status, 'active');
    assert.equal(status.stats[0].value, 2); // Total = 2
    assert.equal(status.stats[1].value, 1); // Active = 1
  });

  it('memory subsystem aggregates all tiers', () => {
    db.prepare('INSERT INTO cortex_operational_memory (entry_id) VALUES (?)').run('m1');
    db.prepare('INSERT INTO cortex_memory_short (entry_id) VALUES (?)').run('s1');
    db.prepare('INSERT INTO cortex_memory_long (entry_id) VALUES (?)').run('l1');
    const status = service.getStatus('memory')!;
    assert.equal(status.status, 'active');
    assert.equal(status.stats[0].value, 1); // Operational
    assert.equal(status.stats[2].value, 1); // Short-term
    assert.equal(status.stats[3].value, 1); // Long-term
  });

  it('governance subsystem shows decisions and rules', () => {
    db.prepare('INSERT INTO cortex_policy_decisions (decision_id, effect) VALUES (?, ?)').run('d1', 'deny');
    db.prepare('INSERT INTO cortex_policy_rules (rule_id, enabled) VALUES (?, ?)').run('r1', 1);
    const status = service.getStatus('governance')!;
    assert.equal(status.stats[0].value, 1); // Decisions
    assert.equal(status.stats[1].value, 1); // Denials
    assert.equal(status.stats[2].value, 1); // Active Rules
  });

  it('simulation subsystem is always idle', () => {
    const status = service.getStatus('simulation')!;
    assert.equal(status.status, 'idle');
  });
});
