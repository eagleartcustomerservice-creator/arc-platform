import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { CortexMetrics } from '../../dist-app/src/cortex/runtime/cortexMetrics.js';

describe('CortexMetrics', () => {
  let metrics: CortexMetrics;

  beforeEach(() => {
    metrics = new CortexMetrics();
  });

  // ── Goals Active ──

  it('setGoalsActive tracks status counts', () => {
    metrics.setGoalsActive('in_progress', 3);
    metrics.setGoalsActive('pending', 2);
    assert.equal(metrics.goalsActive.in_progress, 3);
    assert.equal(metrics.goalsActive.pending, 2);
  });

  it('updateGoalCounts replaces all counts', () => {
    metrics.setGoalsActive('old', 5);
    metrics.updateGoalCounts({ new: 1 });
    assert.equal(metrics.goalsActive.new, 1);
    assert.equal(metrics.goalsActive.old, undefined);
  });

  // ── Tasks Dispatched ──

  it('incTasksDispatched increments counter', () => {
    metrics.incTasksDispatched('security_event');
    metrics.incTasksDispatched('security_event');
    metrics.incTasksDispatched('asset_verification');
    assert.equal(metrics.tasksDispatched.security_event, 2);
    assert.equal(metrics.tasksDispatched.asset_verification, 1);
    assert.equal(metrics.totalTasksDispatched, 3);
  });

  it('totalTasksDispatched returns 0 initially', () => {
    assert.equal(metrics.totalTasksDispatched, 0);
  });

  // ── Agent Utilization ──

  it('setAgentUtilization tracks utilization', () => {
    metrics.setAgentUtilization('fraud', 0.5);
    metrics.setAgentUtilization('verification', 0.8);
    assert.equal(metrics.agentUtilization.fraud, 0.5);
    assert.equal(metrics.agentUtilization.verification, 0.8);
  });

  // ── Feedback Score Histogram ──

  it('observeFeedbackScore updates histogram', () => {
    metrics.observeFeedbackScore(75);
    metrics.observeFeedbackScore(85);
    const stats = metrics.feedbackScoreStats;
    assert.equal(stats.count, 2);
    assert.equal(stats.sum, 160);
    assert.equal(stats.avg, 80);
  });

  it('empty feedback score histogram', () => {
    const stats = metrics.feedbackScoreStats;
    assert.equal(stats.count, 0);
    assert.equal(stats.avg, 0);
  });

  // ── Planning Duration Histogram ──

  it('observePlanningDuration updates histogram', () => {
    metrics.observePlanningDuration(10);
    metrics.observePlanningDuration(30);
    const stats = metrics.planningDurationStats;
    assert.equal(stats.count, 2);
    assert.equal(stats.avg, 20);
  });

  it('empty planning duration histogram', () => {
    const stats = metrics.planningDurationStats;
    assert.equal(stats.count, 0);
    assert.equal(stats.avg, 0);
  });

  // ── Prometheus Text Output ──

  it('getPrometheusMetrics returns text format', () => {
    metrics.setGoalsActive('in_progress', 2);
    metrics.incTasksDispatched('security_event');
    metrics.setAgentUtilization('fraud', 0.5);
    metrics.observeFeedbackScore(80);
    metrics.observePlanningDuration(15);

    const text = metrics.getPrometheusMetrics();
    assert.ok(text.includes('cortex_goals_active{status="in_progress"} 2'));
    assert.ok(text.includes('cortex_tasks_dispatched_total{category="security_event"} 1'));
    assert.ok(text.includes('cortex_agent_utilization{agent="fraud"} 0.5'));
    assert.ok(text.includes('cortex_learning_feedback_score_count 1'));
    assert.ok(text.includes('cortex_planning_duration_ms_count 1'));
  });

  it('getPrometheusMetrics includes HELP and TYPE lines', () => {
    const text = metrics.getPrometheusMetrics();
    assert.ok(text.includes('# HELP cortex_goals_active'));
    assert.ok(text.includes('# TYPE cortex_goals_active gauge'));
    assert.ok(text.includes('# TYPE cortex_tasks_dispatched_total counter'));
    assert.ok(text.includes('# TYPE cortex_learning_feedback_score histogram'));
    assert.ok(text.includes('# TYPE cortex_planning_duration_ms histogram'));
  });

  // ── Reset ──

  it('reset clears all metrics', () => {
    metrics.setGoalsActive('in_progress', 5);
    metrics.incTasksDispatched('test');
    metrics.setAgentUtilization('test', 1);
    metrics.observeFeedbackScore(50);
    metrics.observePlanningDuration(10);

    metrics.reset();

    assert.deepEqual(metrics.goalsActive, {});
    assert.equal(metrics.totalTasksDispatched, 0);
    assert.deepEqual(metrics.agentUtilization, {});
    assert.equal(metrics.feedbackScoreStats.count, 0);
    assert.equal(metrics.planningDurationStats.count, 0);
  });
});
