'use client';

import { useMemo } from 'react';
import { MetricCell } from './MetricCell';

interface EconomicStripProps {
  goalsSummary: unknown;
  activeTasks: unknown;
  orchStats: unknown;
  learningStats: unknown;
}

function safeNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number') return val;
  if (typeof val === 'string') {
    const n = parseFloat(val);
    return isNaN(n) ? fallback : n;
  }
  return fallback;
}

export function EconomicStrip({ goalsSummary, activeTasks, orchStats, learningStats }: EconomicStripProps) {
  const metrics = useMemo(() => {
    const goals = goalsSummary as Record<string, unknown> | null;
    const tasks = activeTasks as Record<string, unknown> | null;
    const orch = orchStats as Record<string, unknown> | null;
    const learn = learningStats as Record<string, unknown> | null;

    // Goals: total active
    const activeGoals = safeNum(goals?.in_progress) + safeNum(goals?.pending) + safeNum(goals?.scheduled);

    // Tasks: active execution count
    const execs = Array.isArray(tasks?.executions) ? tasks.executions.length : 0;

    // Agent utilization: average across pool
    const pool = Array.isArray(orch?.agent_pool) ? orch.agent_pool as Array<{ active_tasks: number; capacity: number }> : [];
    const totalCap = pool.reduce((s, a) => s + (a.capacity || 0), 0);
    const totalActive = pool.reduce((s, a) => s + (a.active_tasks || 0), 0);
    const utilPct = totalCap > 0 ? Math.round((totalActive / totalCap) * 100) : 0;

    // Learning trend
    const trendScore = safeNum(learn?.trend_score ?? learn?.average_feedback_score, 0);
    const trendDisplay = trendScore > 0 ? trendScore.toFixed(1) : '--';

    // Strategy count
    const stratCount = safeNum(learn?.total_strategies ?? learn?.strategy_variants, 0);

    return { activeGoals, execs, utilPct, trendDisplay, stratCount };
  }, [goalsSummary, activeTasks, orchStats, learningStats]);

  return (
    <div className="flex items-stretch border-t border-arc-border-1 bg-arc-bg-1/80 backdrop-blur-sm shrink-0" style={{ height: 76 }}>
      <MetricCell
        label="Active Goals"
        value={metrics.activeGoals}
        color="var(--arc-gold-1)"
      />
      <MetricCell
        label="Executions"
        value={metrics.execs}
        color="var(--arc-info)"
      />
      <MetricCell
        label="Agent Load"
        value={`${metrics.utilPct}%`}
        color="var(--arc-warning)"
      />
      <MetricCell
        label="Learn Score"
        value={metrics.trendDisplay}
        color="var(--arc-success)"
      />
      <MetricCell
        label="Strategies"
        value={metrics.stratCount}
        color="#8B7EC8"
      />
    </div>
  );
}
