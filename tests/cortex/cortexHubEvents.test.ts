import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { CortexHubEventEmitter } from '../../dist-app/src/cortex/infrastructure/hubEventEmitter.js';

describe('CortexHubEventEmitter', () => {
  let db: any;
  let emitter: CortexHubEventEmitter;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS domain_event (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        event_version TEXT NOT NULL DEFAULT '1.0',
        occurred_at TEXT NOT NULL,
        ingested_at TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        actor_id TEXT,
        actor_type TEXT,
        event_data TEXT NOT NULL,
        correlation_id TEXT,
        causation_id TEXT,
        metadata TEXT,
        partition_key TEXT NOT NULL,
        CHECK (json_valid(event_data)),
        CHECK (metadata IS NULL OR json_valid(metadata))
      );
    `);
    emitter = new CortexHubEventEmitter(db);
  });

  after(() => db.close());
  beforeEach(() => { db.exec('DELETE FROM domain_event'); });

  function getEvents(): any[] {
    return db.prepare('SELECT * FROM domain_event ORDER BY occurred_at DESC').all().map((r: any) => ({
      ...r,
      event_data: JSON.parse(r.event_data),
    }));
  }

  /* ── Execution Lifecycle ──────────────────────────────── */

  describe('Execution events', () => {
    it('emits execution started', async () => {
      const id = await emitter.emitExecutionStarted({
        executionId: 'exec-1', planId: 'plan-1', intentCategory: 'asset_verification',
        intentSub: 'verify_all', taskCount: 5, goalId: 'goal-1', strategyVariant: 'parallel', riskTier: 2,
      });
      assert.ok(id);
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.execution_started');
      assert.equal(events[0].aggregate_type, 'cortex_execution');
      assert.equal(events[0].aggregate_id, 'exec-1');
      assert.equal(events[0].correlation_id, 'exec-1');
      assert.equal(events[0].event_data.task_count, 5);
      assert.equal(events[0].event_data.strategy_variant, 'parallel');
    });

    it('emits execution completed', async () => {
      await emitter.emitExecutionCompleted({
        executionId: 'exec-1', goalId: 'goal-1', completed: 4, failed: 1, skipped: 0, total: 5, durationMs: 1200,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.execution_completed');
      assert.equal(events[0].event_data.completed, 4);
      assert.equal(events[0].event_data.duration_ms, 1200);
    });

    it('emits execution failed', async () => {
      await emitter.emitExecutionFailed({
        executionId: 'exec-1', goalId: 'goal-1', reason: 'policy denied', completed: 2, total: 5,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.execution_failed');
      assert.equal(events[0].event_data.reason, 'policy denied');
    });
  });

  /* ── Goal Lifecycle ───────────────────────────────────── */

  describe('Goal events', () => {
    it('emits goal created', async () => {
      await emitter.emitGoalCreated({
        goalId: 'goal-1', title: 'Verify batch', category: 'asset_verification', priority: 'high',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.goal_created');
      assert.equal(events[0].aggregate_type, 'cortex_goal');
      assert.equal(events[0].event_data.title, 'Verify batch');
      assert.equal(events[0].event_data.priority, 'high');
    });

    it('emits goal started', async () => {
      await emitter.emitGoalStarted({ goalId: 'goal-1', agent: 'verification_agent' });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.goal_started');
      assert.equal(events[0].event_data.agent, 'verification_agent');
    });

    it('emits goal progress', async () => {
      await emitter.emitGoalProgress({ goalId: 'goal-1', progressPct: 60 });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.goal_progress');
      assert.equal(events[0].event_data.progress_pct, 60);
    });

    it('emits goal completed', async () => {
      await emitter.emitGoalCompleted({ goalId: 'goal-1', title: 'Verify batch' });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.goal_completed');
    });

    it('emits goal failed', async () => {
      await emitter.emitGoalFailed({ goalId: 'goal-1', error: 'timeout' });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.goal_failed');
      assert.equal(events[0].event_data.error, 'timeout');
    });
  });

  /* ── Agent Events ─────────────────────────────────────── */

  describe('Agent events', () => {
    it('emits agent dispatched', async () => {
      await emitter.emitAgentDispatched({
        executionId: 'exec-1', taskId: 'task-1', agentType: 'fraud', description: 'Scan for duplicates',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.agent_dispatched');
      assert.equal(events[0].aggregate_type, 'cortex_agent');
      assert.equal(events[0].event_data.agent_type, 'fraud');
    });

    it('emits agent completed', async () => {
      await emitter.emitAgentCompleted({
        executionId: 'exec-1', taskId: 'task-1', agentType: 'fraud', success: true, summary: 'No duplicates found',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.agent_completed');
      assert.equal(events[0].event_data.success, true);
    });
  });

  /* ── Tool Events ──────────────────────────────────────── */

  describe('Tool events', () => {
    it('emits tool invoked', async () => {
      await emitter.emitToolInvoked({
        toolId: 'asset.fingerprint', executionId: 'exec-1', success: true, durationMs: 250,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.tool_invoked');
      assert.equal(events[0].aggregate_type, 'cortex_tool');
      assert.equal(events[0].event_data.duration_ms, 250);
    });
  });

  /* ── Workflow Events ──────────────────────────────────── */

  describe('Workflow events', () => {
    it('emits workflow started', async () => {
      await emitter.emitWorkflowStarted({
        workflowId: 'wf-1', workflowName: 'chroma_intake', executionId: 'exec-1',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.workflow_started');
      assert.equal(events[0].event_data.workflow_name, 'chroma_intake');
    });

    it('emits workflow completed', async () => {
      await emitter.emitWorkflowCompleted({
        workflowId: 'wf-1', workflowName: 'chroma_intake', success: true, stepsCompleted: 8,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.workflow_completed');
      assert.equal(events[0].event_data.steps_completed, 8);
    });
  });

  /* ── Policy Events ────────────────────────────────────── */

  describe('Policy events', () => {
    it('emits policy decision', async () => {
      await emitter.emitPolicyDecision({
        decisionId: 'pd-1', effect: 'deny', ruleId: 'rule-42', subject: 'artist-1', action: 'publish',
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.policy_decision');
      assert.equal(events[0].event_data.effect, 'deny');
      assert.equal(events[0].event_data.rule_id, 'rule-42');
    });
  });

  /* ── Learning Events ──────────────────────────────────── */

  describe('Learning events', () => {
    it('emits learning recorded', async () => {
      await emitter.emitLearningRecorded({
        executionId: 'exec-1', intentCategory: 'asset_verification', success: true, strategyVariant: 'parallel', durationMs: 3500,
      });
      const events = getEvents();
      assert.equal(events[0].event_type, 'cortex.learning_recorded');
      assert.equal(events[0].event_data.strategy_variant, 'parallel');
      assert.equal(events[0].event_data.duration_ms, 3500);
    });
  });

  /* ── Graceful Degradation ─────────────────────────────── */

  describe('Graceful degradation', () => {
    it('returns null when no db provided', async () => {
      const noDbEmitter = new CortexHubEventEmitter();
      const result = await noDbEmitter.emitExecutionStarted({
        executionId: 'x', planId: 'p', intentCategory: 'c', intentSub: 's', taskCount: 1, goalId: 'g',
      });
      assert.equal(result, null);
    });

    it('does not throw on emit failure', async () => {
      // Close db to simulate failure
      const tempDb = new Database(':memory:');
      const badEmitter = new CortexHubEventEmitter(tempDb);
      tempDb.close();
      const result = await badEmitter.emitGoalCreated({
        goalId: 'g1', title: 't', category: 'c', priority: 'medium',
      });
      assert.equal(result, null);
    });
  });
});
