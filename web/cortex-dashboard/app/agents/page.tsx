'use client';

import { useEffect } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { KpiCard } from '@arc/shared/components/KpiCard';
import { usePolling } from '../../hooks/usePolling';
import { useEventStream } from '../../hooks/useEventStream';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Agent definitions (mirrors index.ts registrations) ── */

const AGENTS = [
  { name: 'fraud', label: 'Fraud Detection', categories: ['security_event'], capacity: 3 },
  { name: 'verification', label: 'Asset Verification', categories: ['asset_verification'], capacity: 3 },
  { name: 'licensing', label: 'Licensing Operations', categories: ['licensing_operation'], capacity: 2 },
  { name: 'conversation', label: 'Conversation', categories: ['user_request', 'market_analysis'], capacity: 3 },
  { name: 'command', label: 'Command Execution', categories: ['system_operation'], capacity: 2 },
];

export default function AgentsPage() {
  const { data: orchestration, refresh: refreshOrch } = usePolling(() => api.cortex.orchestrationStats(), 5000);
  const { data: tasks, refresh: refreshTasks } = usePolling(() => api.cortex.tasksActive(), 5000);

  // SSE — auto-refresh on agent dispatch events
  const { latest } = useEventStream();
  useEffect(() => {
    if (!latest) return;
    if (latest.type === 'agent:dispatched') {
      refreshOrch();
      refreshTasks();
    }
  }, [latest]); // eslint-disable-line react-hooks/exhaustive-deps

  const utilization = orchestration?.agent_utilization ?? {};

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Agent Pool</h1>
        <p className="mt-1 text-sm text-arc-text-3">Multi-agent orchestration monitoring</p>
      </div>

      {/* ── Orchestration KPIs ─────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="Active Executions" value={orchestration?.active_executions ?? 0} />
        <KpiCard label="Recent Executions" value={orchestration?.recent_executions ?? 0} />
        <KpiCard label="Parallel Capable" value={orchestration?.parallel_capable ?? 0} />
        <KpiCard label="Total Agents" value={AGENTS.length} />
      </div>

      {/* ── Agent Cards ───────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {AGENTS.map((agent) => {
          const util = utilization[agent.name];
          const activeCount = util?.active ?? 0;
          const capacity = util?.capacity ?? agent.capacity;
          const usagePct = capacity > 0 ? Math.round((activeCount / capacity) * 100) : 0;

          return (
            <div key={agent.name} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-arc-text-1">{agent.label}</h3>
                <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  activeCount > 0 ? 'text-arc-gold-1' : 'text-arc-text-3'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${activeCount > 0 ? 'bg-arc-gold-1 animate-pulse' : 'bg-arc-bg-3'}`} />
                  {activeCount > 0 ? 'Active' : 'Idle'}
                </span>
              </div>

              <div className="space-y-2 text-xs text-arc-text-3">
                <div className="flex justify-between">
                  <span>Categories</span>
                  <span className="text-arc-text-2">{agent.categories.join(', ')}</span>
                </div>
                <div className="flex justify-between">
                  <span>Active / Capacity</span>
                  <span className="text-arc-text-2 font-mono">{activeCount} / {capacity}</span>
                </div>
              </div>

              {/* Utilization bar */}
              <div className="mt-3">
                <div className="flex justify-between text-[10px] text-arc-text-3 mb-1">
                  <span>Utilization</span>
                  <span>{usagePct}%</span>
                </div>
                <div className="h-1.5 w-full bg-arc-bg-3 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      usagePct > 80 ? 'bg-arc-danger' : usagePct > 50 ? 'bg-arc-warning' : 'bg-arc-gold-1'
                    }`}
                    style={{ width: `${usagePct}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
