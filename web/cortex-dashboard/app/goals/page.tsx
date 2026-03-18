'use client';

import { useState, useEffect } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { KpiCard } from '@arc/shared/components/KpiCard';
import { usePolling } from '../../hooks/usePolling';
import { useEventStream } from '../../hooks/useEventStream';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const STATUS_FILTERS = ['all', 'pending', 'scheduled', 'in_progress', 'blocked', 'completed', 'failed'] as const;

export default function GoalsPage() {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const { data: summary, refresh: refreshSummary } = usePolling(() => api.cortex.goalsSummary(), 10000);
  const { data: goals, refresh } = usePolling(
    () => api.cortex.goalsList(statusFilter === 'all' ? undefined : statusFilter),
    5000,
  );
  // SSE — auto-refresh on goal events
  const { latest } = useEventStream();
  useEffect(() => {
    if (!latest) return;
    if (latest.type === 'goal:progress' || latest.type === 'goal:completed') {
      refresh();
      refreshSummary();
    }
  }, [latest]); // eslint-disable-line react-hooks/exhaustive-deps

  const [acting, setActing] = useState<string | null>(null);

  const goalList: any[] = goals?.goals ?? goals?.data ?? [];

  const handleAction = async (goalId: string, action: 'start' | 'pause' | 'cancel') => {
    setActing(goalId);
    try {
      if (action === 'start') await api.cortex.goalStart(goalId);
      else if (action === 'pause') await api.cortex.goalPause(goalId);
      else if (action === 'cancel') await api.cortex.goalCancel(goalId);
      refresh();
    } finally {
      setActing(null);
    }
  };

  const counts = summary?.summary ?? summary?.data ?? {};

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Goal Engine</h1>
        <p className="mt-1 text-sm text-arc-text-3">Autonomous goal lifecycle management</p>
      </div>

      {/* ── Summary KPIs ──────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <KpiCard label="Pending" value={counts.pending ?? 0} />
        <KpiCard label="In Progress" value={counts.in_progress ?? 0} />
        <KpiCard label="Blocked" value={counts.blocked ?? 0} />
        <KpiCard label="Completed" value={counts.completed ?? 0} />
        <KpiCard label="Failed" value={counts.failed ?? 0} />
      </div>

      {/* ── Status Filter ─────────────────────────────── */}
      <div className="flex gap-2 flex-wrap">
        {STATUS_FILTERS.map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={[
              'px-3 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] border transition-colors capitalize',
              statusFilter === s
                ? 'bg-arc-gold-dim text-arc-gold-1 border-arc-gold-border'
                : 'bg-arc-bg-2 text-arc-text-3 border-arc-border-1 hover:text-arc-text-1',
            ].join(' ')}
          >
            {s}
          </button>
        ))}
      </div>

      {/* ── Goal List ─────────────────────────────────── */}
      {goalList.length === 0 ? (
        <p className="text-sm text-arc-text-3 py-4">No goals match the current filter</p>
      ) : (
        <div className="space-y-3">
          {goalList.map((goal: any) => (
            <div key={goal.goal_id} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <PriorityBadge priority={goal.priority} />
                    <StatusBadge status={goal.status} />
                  </div>
                  <p className="text-sm font-medium text-arc-text-1 truncate">{goal.title}</p>
                  <p className="text-xs text-arc-text-3 mt-0.5">{goal.description}</p>
                  <div className="flex items-center gap-4 mt-2 text-xs text-arc-text-3">
                    <span>Category: {goal.category}</span>
                    {goal.assigned_agent && <span>Agent: {goal.assigned_agent}</span>}
                    {goal.deadline_at && <span>Deadline: {new Date(goal.deadline_at).toLocaleDateString()}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {(goal.status === 'pending' || goal.status === 'scheduled') && (
                    <button
                      onClick={() => handleAction(goal.goal_id, 'start')}
                      disabled={acting === goal.goal_id}
                      className="px-3 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-success/10 text-arc-success border border-arc-success/20 hover:bg-arc-success/20 disabled:opacity-50"
                    >
                      Start
                    </button>
                  )}
                  {goal.status === 'in_progress' && (
                    <button
                      onClick={() => handleAction(goal.goal_id, 'pause')}
                      disabled={acting === goal.goal_id}
                      className="px-3 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-warning/10 text-arc-warning border border-arc-warning/20 hover:bg-arc-warning/20 disabled:opacity-50"
                    >
                      Pause
                    </button>
                  )}
                  {(goal.status === 'pending' || goal.status === 'in_progress' || goal.status === 'blocked') && (
                    <button
                      onClick={() => handleAction(goal.goal_id, 'cancel')}
                      disabled={acting === goal.goal_id}
                      className="px-3 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-danger/10 text-arc-danger border border-arc-danger/20 hover:bg-arc-danger/20 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
              {/* Progress bar */}
              {goal.progress_pct != null && (
                <div className="mt-3 flex items-center gap-3">
                  <div className="flex-1 h-1.5 bg-arc-bg-3 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-arc-gold-1 rounded-full transition-all"
                      style={{ width: `${goal.progress_pct}%` }}
                    />
                  </div>
                  <span className="text-xs font-mono text-arc-text-3">{goal.progress_pct}%</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PriorityBadge({ priority }: { priority: string }) {
  const colors: Record<string, string> = {
    critical: 'bg-arc-danger/10 text-arc-danger border-arc-danger/20',
    high: 'bg-arc-warning/10 text-arc-warning border-arc-warning/20',
    medium: 'bg-arc-info/10 text-arc-info border-arc-info/20',
    low: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-2',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${colors[priority] ?? colors.low}`}>
      {priority}
    </span>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    pending: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-2',
    scheduled: 'bg-arc-info/10 text-arc-info border-arc-info/20',
    in_progress: 'bg-arc-gold-dim text-arc-gold-1 border-arc-gold-border',
    blocked: 'bg-arc-danger/10 text-arc-danger border-arc-danger/20',
    paused: 'bg-arc-warning/10 text-arc-warning border-arc-warning/20',
    completed: 'bg-arc-success/10 text-arc-success border-arc-success/20',
    failed: 'bg-arc-danger/10 text-arc-danger border-arc-danger/20',
    cancelled: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-2',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${colors[status] ?? colors.pending}`}>
      {status}
    </span>
  );
}
