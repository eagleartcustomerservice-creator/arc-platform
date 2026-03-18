'use client';

import { useEffect } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { KpiCard } from '@arc/shared/components/KpiCard';
import { usePolling } from '../../hooks/usePolling';
import { useEventStream } from '../../hooks/useEventStream';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function LearningPage() {
  const { data: stats, refresh: refreshStats } = usePolling(() => api.cortex.learningStats(), 10000);
  const { data: experiences, refresh: refreshExp } = usePolling(() => api.cortex.learningExperiences(30), 10000);

  // SSE — auto-refresh on learning events
  const { latest } = useEventStream();
  useEffect(() => {
    if (!latest) return;
    if (latest.type === 'learning:experience') {
      refreshStats();
      refreshExp();
    }
  }, [latest]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = stats?.stats ?? {};
  const expList: any[] = experiences?.experiences ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Learning Engine</h1>
        <p className="mt-1 text-sm text-arc-text-3">Adaptive learning from execution outcomes</p>
      </div>

      {/* ── Stats KPIs ────────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="Total Experiences" value={s.total_experiences ?? 0} />
        <KpiCard label="Avg Feedback Score" value={s.avg_feedback_score?.toFixed(1) ?? 'N/A'} />
        <KpiCard label="Trend" value={s.trend ?? 'N/A'} />
        <KpiCard label="Strategy Variants" value={s.strategy_count ?? 0} />
      </div>

      {/* ── Strategy Performance ──────────────────────── */}
      {s.strategies && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Strategy Performance</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {Object.entries(s.strategies ?? {}).map(([key, perf]: [string, any]) => (
              <div key={key} className="bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
                <p className="text-sm font-semibold text-arc-text-1 capitalize mb-2">{key}</p>
                <div className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Avg Score</span>
                    <span className="text-arc-text-1 font-mono">{perf.avg_score?.toFixed(1) ?? '-'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Executions</span>
                    <span className="text-arc-text-1 font-mono">{perf.execution_count ?? 0}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-arc-text-3">Success Rate</span>
                    <span className="text-arc-text-1 font-mono">{perf.success_rate ? `${(perf.success_rate * 100).toFixed(0)}%` : '-'}</span>
                  </div>
                </div>
                {/* Score bar */}
                <div className="mt-2 h-1.5 w-full bg-arc-bg-3 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-arc-gold-1 rounded-full"
                    style={{ width: `${perf.avg_score ?? 0}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Recent Experiences ─────────────────────────── */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Recent Experiences</h2>
        {expList.length === 0 ? (
          <p className="text-sm text-arc-text-3">No experiences recorded yet</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 border-b border-arc-border-1">
                  <th className="pb-2 pr-4">Execution</th>
                  <th className="pb-2 pr-4">Category</th>
                  <th className="pb-2 pr-4">Strategy</th>
                  <th className="pb-2 pr-4">Score</th>
                  <th className="pb-2 pr-4">Status</th>
                  <th className="pb-2">Duration</th>
                </tr>
              </thead>
              <tbody>
                {expList.map((exp: any, i: number) => (
                  <tr key={exp.experience_id ?? i} className="border-b border-arc-border-1 last:border-b-0">
                    <td className="py-2 pr-4 font-mono text-xs text-arc-text-3">{(exp.execution_id ?? '').slice(0, 8)}</td>
                    <td className="py-2 pr-4 text-arc-text-2">{exp.intent_category ?? '-'}</td>
                    <td className="py-2 pr-4 text-arc-text-2 capitalize">{exp.strategy_variant ?? '-'}</td>
                    <td className="py-2 pr-4">
                      <span className={`font-mono font-semibold ${
                        (exp.feedback_score ?? 0) >= 70 ? 'text-arc-success' :
                        (exp.feedback_score ?? 0) >= 40 ? 'text-arc-warning' : 'text-arc-danger'
                      }`}>
                        {exp.feedback_score?.toFixed(0) ?? '-'}
                      </span>
                    </td>
                    <td className="py-2 pr-4">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        exp.outcome_status === 'completed'
                          ? 'bg-arc-success/10 text-arc-success border-arc-success/20'
                          : 'bg-arc-danger/10 text-arc-danger border-arc-danger/20'
                      }`}>
                        {exp.outcome_status ?? '-'}
                      </span>
                    </td>
                    <td className="py-2 text-xs text-arc-text-3 font-mono">{exp.duration_ms ? `${(exp.duration_ms / 1000).toFixed(1)}s` : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
