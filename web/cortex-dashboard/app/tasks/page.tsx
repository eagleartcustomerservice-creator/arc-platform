'use client';

import { useState, useEffect } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { Tabs, TabPanel } from '@arc/shared/components/Tabs';
import { usePolling } from '../../hooks/usePolling';
import { useEventStream } from '../../hooks/useEventStream';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function TasksPage() {
  const [activeTab, setActiveTab] = useState('active');
  const { data: active, loading: activeLoading, refresh: refreshActive } = usePolling(() => api.cortex.tasksActive(), 3000);
  const { data: history, loading: historyLoading, refresh: refreshHistory } = usePolling(() => api.cortex.tasksHistory(50), 10000);

  // SSE — auto-refresh on task events
  const { latest } = useEventStream();
  useEffect(() => {
    if (!latest) return;
    if (latest.type === 'task:completed' || latest.type === 'task:failed') {
      refreshActive();
      refreshHistory();
    }
  }, [latest]); // eslint-disable-line react-hooks/exhaustive-deps
  const [previewText, setPreviewText] = useState('');
  const [previewResult, setPreviewResult] = useState<any>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);

  const handleCancel = async (executionId: string) => {
    setCancelling(executionId);
    try {
      await api.cortex.taskCancel(executionId);
      refreshActive();
    } finally {
      setCancelling(null);
    }
  };

  const handlePreview = async () => {
    if (!previewText.trim()) return;
    const result = await api.cortex.tasksPreview(previewText);
    setPreviewResult(result);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Task Engine</h1>
        <p className="mt-1 text-sm text-arc-text-3">Autonomous task execution monitoring and control</p>
      </div>

      <Tabs
        tabs={[
          { id: 'active', label: 'Active', badge: active?.count },
          { id: 'history', label: 'History', badge: history?.count },
          { id: 'preview', label: 'Strategy Preview' },
        ]}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* ── Active Executions ─────────────────────────── */}
      <TabPanel tabId="active" activeTab={activeTab}>
        {activeLoading ? (
          <p className="text-sm text-arc-text-3 py-4">Loading...</p>
        ) : !active?.executions?.length ? (
          <p className="text-sm text-arc-text-3 py-4">No active executions</p>
        ) : (
          <div className="space-y-3">
            {active.executions.map((ex: any) => (
              <div key={ex.execution_id} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-mono text-xs text-arc-text-3">{ex.execution_id}</p>
                    <p className="text-sm text-arc-text-1 mt-1">Plan: {ex.plan_id}</p>
                  </div>
                  <button
                    onClick={() => handleCancel(ex.execution_id)}
                    disabled={cancelling === ex.execution_id}
                    className="px-3 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-danger/10 text-arc-danger border border-arc-danger/20 hover:bg-arc-danger/20 disabled:opacity-50 transition-colors"
                  >
                    {cancelling === ex.execution_id ? 'Cancelling...' : 'Cancel'}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-4 mt-3 text-xs">
                  <div>
                    <span className="text-arc-text-3">Tasks</span>
                    <p className="text-arc-text-1 font-semibold">{ex.task_count}</p>
                  </div>
                  <div>
                    <span className="text-arc-text-3">Completed</span>
                    <p className="text-arc-success font-semibold">{ex.subtask_progress?.completed ?? 0}</p>
                  </div>
                  <div>
                    <span className="text-arc-text-3">Running</span>
                    <p className="text-arc-info font-semibold">{ex.subtask_progress?.running ?? 0}</p>
                  </div>
                  <div>
                    <span className="text-arc-text-3">Failed</span>
                    <p className="text-arc-danger font-semibold">{ex.subtask_progress?.failed ?? 0}</p>
                  </div>
                </div>
                {/* Progress bar */}
                <div className="mt-3 h-1.5 w-full bg-arc-bg-3 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-arc-gold-1 rounded-full transition-all"
                    style={{
                      width: `${ex.task_count > 0
                        ? ((ex.subtask_progress?.completed ?? 0) / ex.task_count) * 100
                        : 0}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </TabPanel>

      {/* ── History ───────────────────────────────────── */}
      <TabPanel tabId="history" activeTab={activeTab}>
        {historyLoading ? (
          <p className="text-sm text-arc-text-3 py-4">Loading...</p>
        ) : !history?.executions?.length ? (
          <p className="text-sm text-arc-text-3 py-4">No execution history</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 border-b border-arc-border-1">
                  <th className="pb-2 pr-4">Execution</th>
                  <th className="pb-2 pr-4">Status</th>
                  <th className="pb-2 pr-4">Tasks</th>
                  <th className="pb-2 pr-4">Summary</th>
                  <th className="pb-2">Duration</th>
                </tr>
              </thead>
              <tbody>
                {history.executions.map((ex: any) => {
                  const startMs = ex.started_at ? new Date(ex.started_at).getTime() : 0;
                  const endMs = ex.completed_at ? new Date(ex.completed_at).getTime() : 0;
                  const durationSec = startMs && endMs ? ((endMs - startMs) / 1000).toFixed(1) : '-';
                  return (
                    <tr key={ex.execution_id} className="border-b border-arc-border-1 last:border-b-0">
                      <td className="py-2 pr-4 font-mono text-xs text-arc-text-3">{ex.execution_id?.slice(0, 8)}</td>
                      <td className="py-2 pr-4">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                          ex.status === 'completed'
                            ? 'bg-arc-success/10 text-arc-success border-arc-success/20'
                            : 'bg-arc-danger/10 text-arc-danger border-arc-danger/20'
                        }`}>
                          {ex.status}
                        </span>
                      </td>
                      <td className="py-2 pr-4 text-arc-text-2">{ex.task_count}</td>
                      <td className="py-2 pr-4 text-arc-text-2 max-w-xs truncate">{ex.summary ?? '-'}</td>
                      <td className="py-2 text-xs text-arc-text-3">{durationSec}s</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </TabPanel>

      {/* ── Strategy Preview ──────────────────────────── */}
      <TabPanel tabId="preview" activeTab={activeTab}>
        <div className="space-y-4">
          <div className="flex gap-3">
            <input
              type="text"
              value={previewText}
              onChange={(e) => setPreviewText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handlePreview()}
              placeholder="Describe a task to preview execution strategies..."
              className="flex-1 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
            />
            <button
              onClick={handlePreview}
              className="px-4 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-black hover:bg-arc-gold-2 transition-colors"
            >
              Preview
            </button>
          </div>

          {previewResult && (
            <div className="space-y-3">
              <p className="text-xs text-arc-text-3">
                Intent: <span className="text-arc-text-1 font-semibold">{previewResult.intent_category}</span>
                {previewResult.selected_variant && (
                  <> | Selected: <span className="text-arc-gold-1 font-semibold">{previewResult.selected_variant}</span></>
                )}
              </p>
              {previewResult.strategies?.map((s: any, i: number) => (
                <div
                  key={i}
                  className={`bg-arc-bg-2 border rounded-[var(--arc-radius-card)] p-4 ${
                    s.variant === previewResult.selected_variant
                      ? 'border-arc-gold-border'
                      : 'border-arc-border-1'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-semibold text-arc-text-1 capitalize">{s.variant}</span>
                    <span className="text-xs font-mono text-arc-text-3">
                      Score: {s.score?.toFixed(1) ?? 'N/A'} | {s.steps} steps | Risk: {s.risk_tier}
                    </span>
                  </div>
                  {s.tasks?.map((t: any, j: number) => (
                    <div key={j} className="flex items-center gap-2 py-1 text-xs text-arc-text-2">
                      <span className="w-5 text-right text-arc-text-3">{j + 1}.</span>
                      <span className="flex-1">{t.description}</span>
                      {t.requires_approval && (
                        <span className="px-1.5 py-0.5 bg-arc-warning/10 text-arc-warning rounded text-[10px]">approval</span>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </TabPanel>
    </div>
  );
}
