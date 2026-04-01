'use client';

import { useEffect, useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { KpiCard } from '@arc/shared/components/KpiCard';
import { usePolling } from '../hooks/usePolling';
import { useEventStream } from '../hooks/useEventStream';
import { useRuntimePayload } from '../hooks/useRuntimePayload';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

type ShellViewMode = 'workspace' | 'runtime' | 'diagnostic';

/* ── View mode tab ────────────────────────────────────────── */

function ViewModeTab({
  mode,
  current,
  onClick,
  label,
}: {
  mode: ShellViewMode;
  current: ShellViewMode;
  onClick: () => void;
  label: string;
}) {
  const active = mode === current;
  return (
    <button
      onClick={onClick}
      className={[
        'px-3 py-1.5 rounded text-xs font-semibold uppercase tracking-wider transition-colors',
        active
          ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
          : 'text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 border border-transparent',
      ].join(' ')}
    >
      {label}
    </button>
  );
}

/* ── Status badge ─────────────────────────────────────── */

function StatusDot({ ok }: { ok: boolean }) {
  return (
    <span className={`inline-block w-2 h-2 rounded-full ${ok ? 'bg-arc-success' : 'bg-arc-danger'}`} />
  );
}

/* ── Subsystem row ────────────────────────────────────── */

function SubsystemRow({ name, available }: { name: string; available: boolean }) {
  return (
    <div className="flex items-center justify-between py-2 px-3 border-b border-arc-border-1 last:border-b-0">
      <span className="text-sm text-arc-text-2">{name}</span>
      <span className="flex items-center gap-2 text-xs">
        <StatusDot ok={available} />
        <span className={available ? 'text-arc-success' : 'text-arc-danger'}>
          {available ? 'Online' : 'Offline'}
        </span>
      </span>
    </div>
  );
}

/* ── Mode badge ──────────────────────────────────────── */

function ModeBadge({ mode }: { mode: string }) {
  const colors: Record<string, string> = {
    execute: 'bg-arc-success/10 text-arc-success border-arc-success/20',
    draft: 'bg-arc-warning/10 text-arc-warning border-arc-warning/20',
    listen: 'bg-arc-info/10 text-arc-info border-arc-info/20',
  };
  const cls = colors[mode] ?? 'bg-arc-bg-3 text-arc-text-3 border-arc-border-2';
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold border uppercase tracking-wide ${cls}`}>
      {mode}
    </span>
  );
}

/* ── Connection banner ───────────────────────────────── */

function ConnectionBanner({ errors }: { errors: Record<string, string | null> }) {
  const errorEntries = Object.entries(errors).filter(([, v]) => v !== null);
  if (errorEntries.length === 0) return null;

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-danger/30 bg-arc-danger/5 p-4">
      <div className="flex items-center gap-2 mb-2">
        <span className="w-2 h-2 rounded-full bg-arc-danger" />
        <span className="text-sm font-semibold text-arc-danger">Connection Issues</span>
      </div>
      <div className="space-y-1">
        {errorEntries.map(([key, msg]) => (
          <p key={key} className="text-xs text-arc-text-3">
            <span className="text-arc-text-2 font-medium">{key}:</span> {msg}
          </p>
        ))}
      </div>
    </div>
  );
}

/* ── Main page ────────────────────────────────────────── */

export default function SystemStatusPage() {
  const [viewMode, setViewMode] = useState<ShellViewMode>('workspace');

  const { data: status, error: statusError, loading: statusLoading, refresh: refreshStatus } = usePolling(() => api.cortex.status(), 10000);
  const { data: tasks, error: tasksError, refresh: refreshTasks } = usePolling(() => api.cortex.tasksActive(), 5000);
  const { data: goals, error: goalsError, refresh: refreshGoals } = usePolling(() => api.cortex.goalsSummary(), 10000);
  const { data: orchestration, error: orchError, refresh: refreshOrch } = usePolling(() => api.cortex.orchestrationStats(), 10000);
  const { data: learning, error: learningError, refresh: refreshLearning } = usePolling(() => api.cortex.learningStats(), 15000);

  // PTT runtime payload (for runtime + diagnostic views)
  const { payload: runtimePayload, refresh: refreshRuntime } = useRuntimePayload();

  // SSE overlay — trigger refresh on relevant events
  const { events: liveEvents, latest, connected } = useEventStream();

  useEffect(() => {
    if (!latest) return;
    const t = latest.type;
    if (t.startsWith('task:')) { refreshTasks(); refreshStatus(); refreshOrch(); }
    if (t.startsWith('goal:')) refreshGoals();
    if (t === 'learning:experience') refreshLearning();
    if (t === 'agent:dispatched') refreshOrch();
  }, [latest]); // eslint-disable-line react-hooks/exhaustive-deps

  // Determine overall system state
  const coreOnline = !!status?.ok;
  const tasksOnline = !!tasks?.ok;
  const goalsOnline = !!goals?.ok;
  const orchOnline = !!orchestration?.ok;
  const learningOnline = !!learning?.ok;
  const systemMode = status?.mode ?? 'unknown';

  // Aggregate errors for connection banner
  const errors: Record<string, string | null> = {
    'Core Status': statusError,
    'Task Engine': tasksError,
    'Goal Engine': goalsError,
    'Orchestrator': orchError,
    'Learning Engine': learningError,
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-arc-text-1 font-display">System Status</h1>
          <p className="mt-1 text-sm text-arc-text-3">Real-time overview of the Cortex Cognitive Core</p>
        </div>
        <div className="flex items-center gap-3">
          {/* ── View mode switcher ─────────────── */}
          <div className="flex items-center gap-1 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-1">
            <ViewModeTab mode="workspace"  current={viewMode} onClick={() => setViewMode('workspace')}  label="Workspace" />
            <ViewModeTab mode="runtime"    current={viewMode} onClick={() => setViewMode('runtime')}    label="Runtime" />
            <ViewModeTab mode="diagnostic" current={viewMode} onClick={() => setViewMode('diagnostic')} label="Diagnostic" />
          </div>
          {!statusLoading && status && <ModeBadge mode={systemMode} />}
          <span className={`inline-flex items-center gap-1.5 text-xs ${connected ? 'text-arc-success' : 'text-arc-text-3'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-arc-success animate-pulse' : 'bg-arc-text-3'}`} />
            {connected ? 'SSE Connected' : 'SSE Disconnected'}
          </span>
        </div>
      </div>

      {/* ── Workspace sections (hidden in runtime/diagnostic view) ── */}
      {viewMode === 'workspace' && <>

      {/* ── Connection Errors ─────────────────────────── */}
      <ConnectionBanner errors={errors} />

      {/* ── Core Status Card ─────────────────────────── */}
      {status && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <div className="flex items-center gap-6 flex-wrap">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Mode</span>
              <div className="mt-1"><ModeBadge mode={systemMode} /></div>
            </div>
            {status.executeUntil && (
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Execute Until</span>
                <p className="mt-1 text-sm text-arc-text-2">{new Date(status.executeUntil).toLocaleString()}</p>
              </div>
            )}
            {status.lastRun && (
              <>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Last Run</span>
                  <p className="mt-1 text-sm text-arc-text-2 font-mono">{status.lastRun.id?.slice(0, 8) ?? '-'}</p>
                </div>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Run Status</span>
                  <div className="mt-1"><StatusBadge status={status.lastRun.status} /></div>
                </div>
              </>
            )}
            {status.health && (
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Health</span>
                {typeof status.health === 'string' ? (
                  <p className="mt-1 text-sm text-arc-text-2 capitalize">{status.health}</p>
                ) : (
                  <div className="mt-1 flex flex-wrap gap-2">
                    {Object.entries(status.health as Record<string, unknown>).map(([key, val]) => {
                      if (key === 'Shortcuts_required') return null;
                      const label = key.replace(/_/g, ' ');
                      const isOk = val === true || val === 'ok' || val === 'healthy';
                      const isBad = val === false || (Array.isArray(val) && val.length > 0);
                      return (
                        <span
                          key={key}
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isOk ? 'bg-arc-success/10 text-arc-success border-arc-success/20'
                            : isBad ? 'bg-arc-warning/10 text-arc-warning border-arc-warning/20'
                            : 'bg-arc-bg-3 text-arc-text-3 border-arc-border-2'
                          }`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${isOk ? 'bg-arc-success' : isBad ? 'bg-arc-warning' : 'bg-arc-text-3'}`} />
                          {label}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── KPI Strip ───────────────────────────────── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard
          label="Active Executions"
          value={tasksOnline ? (tasks?.count ?? 0) : (statusError ? '--' : 0)}
        />
        <KpiCard
          label="Active Goals"
          value={goalsOnline ? (goals?.summary?.in_progress ?? goals?.data?.active ?? 0) : (goalsError ? '--' : 0)}
        />
        <KpiCard
          label="Orchestrations"
          value={orchOnline ? (orchestration?.active_executions ?? 0) : (orchError ? '--' : 0)}
        />
        <KpiCard
          label="Learning Score"
          value={learningOnline ? (learning?.stats?.trend ?? 'N/A') : (learningError ? '--' : 'N/A')}
        />
      </div>

      {/* ── Subsystem Health ─────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Cognitive Subsystems</h2>
          {statusLoading ? (
            <p className="text-sm text-arc-text-3">Loading...</p>
          ) : (
            <div>
              <SubsystemRow name="Intent Router" available={coreOnline} />
              <SubsystemRow name="Reasoning Engine" available={coreOnline} />
              <SubsystemRow name="Task Planner" available={coreOnline} />
              <SubsystemRow name="Strategic Planner" available={coreOnline} />
              <SubsystemRow name="Simulation Engine" available={coreOnline} />
              <SubsystemRow name="Learning Engine" available={learningOnline} />
              <SubsystemRow name="Goal Evaluator" available={goalsOnline} />
              <SubsystemRow name="Knowledge Engine" available={coreOnline} />
              <SubsystemRow name="Memory Engine" available={coreOnline} />
            </div>
          )}
        </div>

        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Execution Infrastructure</h2>
          <div>
            <SubsystemRow name="Autonomous Task Engine" available={tasksOnline} />
            <SubsystemRow name="Multi-Agent Orchestrator" available={orchOnline} />
            <SubsystemRow name="Execution Controller" available={coreOnline} />
            <SubsystemRow name="Workflow Engine" available={coreOnline} />
            <SubsystemRow name="Tool Invoker" available={coreOnline} />
          </div>

          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4 mt-6">Agent Pool</h2>
          <div>
            <SubsystemRow name="Fraud Agent" available={coreOnline} />
            <SubsystemRow name="Verification Agent" available={coreOnline} />
            <SubsystemRow name="Licensing Agent" available={coreOnline} />
            <SubsystemRow name="Conversation Agent" available={coreOnline} />
            <SubsystemRow name="Command Agent" available={coreOnline} />
          </div>
        </div>
      </div>

      {/* ── Proactive Insights ──────────────────────── */}
      <ProactiveInsights events={liveEvents} />

      {/* ── Live Event Feed ──────────────────────────── */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3">Live Event Feed</h2>
          <span className={`inline-flex items-center gap-1.5 text-xs ${connected ? 'text-arc-success' : 'text-arc-text-3'}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-arc-success animate-pulse' : 'bg-arc-text-3'}`} />
            {connected ? 'Connected' : 'Disconnected'}
          </span>
        </div>
        {liveEvents.length === 0 ? (
          <p className="text-sm text-arc-text-3">Waiting for events...</p>
        ) : (
          <div className="space-y-1 max-h-48 overflow-y-auto">
            {liveEvents.slice(0, 20).map((ev, i) => (
              <div key={i} className="flex items-center gap-2 text-xs py-1 border-b border-arc-border-1 last:border-b-0">
                <span className="text-arc-text-3 w-16 shrink-0">{new Date(ev.timestamp).toLocaleTimeString()}</span>
                <span className="font-mono text-arc-gold-1">{ev.type}</span>
                <span className="text-arc-text-2 truncate">{JSON.stringify(ev.data).slice(0, 80)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── End workspace sections ────────────────────── */}
      </>}

      {/* ── Recent Activity (workspace only) ────────── */}
      {viewMode === 'workspace' && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Recent Executions</h2>
          <RecentExecutions />
        </div>
      )}

      {/* ── Runtime view ─────────────────────────────── */}
      {viewMode === 'runtime' && (
        <div className="space-y-6">
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-3">PTT Runtime State</h2>
            {runtimePayload ? (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs font-mono">
                <div>
                  <span className="text-arc-text-3 uppercase tracking-wider text-[10px]">Regime</span>
                  <p className="text-lg font-bold text-arc-gold-1 mt-0.5">{runtimePayload.modeState.regime}</p>
                </div>
                <div>
                  <span className="text-arc-text-3 uppercase tracking-wider text-[10px]">R_Θ Readiness</span>
                  <p className="text-sm text-arc-text-1 mt-0.5">{runtimePayload.thresholdState.readinessScore.toExponential(3)}</p>
                </div>
                <div>
                  <span className="text-arc-text-3 uppercase tracking-wider text-[10px]">Dominant Ch.</span>
                  <p className="text-sm text-arc-text-1 mt-0.5">{runtimePayload.routingState.routeOrdering[0]}</p>
                </div>
                <div>
                  <span className="text-arc-text-3 uppercase tracking-wider text-[10px]">Δ Gap</span>
                  <p className="text-sm text-arc-text-1 mt-0.5">{runtimePayload.routingState.dominanceGap.toFixed(4)}</p>
                </div>
                <div>
                  <span className="text-arc-text-3 uppercase tracking-wider text-[10px]">λ (eV)</span>
                  <p className="text-sm text-arc-text-1 mt-0.5">{runtimePayload.session.currentScaleEV?.toFixed(2) ?? '—'}</p>
                </div>
                <div>
                  <span className="text-arc-text-3 uppercase tracking-wider text-[10px]">Mode</span>
                  <p className="text-sm text-arc-text-1 mt-0.5 truncate">{runtimePayload.modeState.modeName}</p>
                </div>
                <div>
                  <span className="text-arc-text-3 uppercase tracking-wider text-[10px]">Handoff Ready</span>
                  <p className={`text-sm font-semibold mt-0.5 ${runtimePayload.thresholdState.handoffReady ? 'text-arc-success' : 'text-arc-text-3'}`}>
                    {runtimePayload.thresholdState.handoffReady ? 'YES' : 'NO'}
                  </p>
                </div>
                <div>
                  <span className="text-arc-text-3 uppercase tracking-wider text-[10px]">Checkpoints</span>
                  <p className="text-sm text-arc-text-1 mt-0.5">{runtimePayload.checkpoints.length}</p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-arc-text-3">Loading runtime payload…</p>
            )}
          </div>
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
            <p className="text-xs text-arc-text-3">
              Full routing weights and threshold diagnostics are in the right rail →
            </p>
          </div>
        </div>
      )}

      {/* ── Diagnostic view ───────────────────────────── */}
      {viewMode === 'diagnostic' && (
        <div className="space-y-6">
          {/* Event log */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Live Event Feed</h2>
            {liveEvents.length === 0 ? (
              <p className="text-sm text-arc-text-3">Waiting for events…</p>
            ) : (
              <div className="space-y-1 max-h-64 overflow-y-auto">
                {liveEvents.slice(0, 50).map((ev, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs py-1 border-b border-arc-border-1 last:border-b-0">
                    <span className="text-arc-text-3 w-16 shrink-0">{new Date(ev.timestamp).toLocaleTimeString()}</span>
                    <span className="font-mono text-arc-gold-1">{ev.type}</span>
                    <span className="text-arc-text-2 truncate">{JSON.stringify(ev.data).slice(0, 100)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* PTT checkpoints */}
          {runtimePayload && (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3">Checkpoints</h2>
                <span className="text-xs text-arc-text-3">{runtimePayload.checkpoints.length} stored</span>
              </div>
              {runtimePayload.checkpoints.length === 0 ? (
                <p className="text-sm text-arc-text-3">No checkpoints yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 border-b border-arc-border-1">
                        <th className="pb-2 pr-3">ID</th>
                        <th className="pb-2 pr-3">Time</th>
                        <th className="pb-2 pr-3">Mode</th>
                        <th className="pb-2 pr-3">Grade</th>
                        <th className="pb-2">Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {runtimePayload.checkpoints.map((cp) => (
                        <tr key={cp.id} className="border-b border-arc-border-1 last:border-b-0">
                          <td className="py-1.5 pr-3 font-mono text-arc-text-3">{cp.id.slice(0, 8)}…</td>
                          <td className="py-1.5 pr-3 text-arc-text-3">{new Date(cp.timestamp).toLocaleTimeString()}</td>
                          <td className="py-1.5 pr-3 font-mono text-arc-text-2">{cp.modeId.replace('MODE_', 'M')}</td>
                          <td className="py-1.5 pr-3 text-arc-text-2">{cp.immutability}</td>
                          <td className="py-1.5 text-arc-text-2 truncate max-w-[200px]">{cp.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Rollback hint */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-2">Rollback & Restore</h2>
            <p className="text-xs text-arc-text-3">
              Full checkpoint browser and rollback controls are available at{' '}
              <a href="/checkpoints" className="text-arc-gold-1 hover:underline">/checkpoints</a>.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Recent executions sub-component ──────────────────── */

function RecentExecutions() {
  const { data, loading } = usePolling(() => api.cortex.tasksHistory(10), 10000);

  if (loading) return <p className="text-sm text-arc-text-3">Loading...</p>;
  if (!data?.executions?.length) return <p className="text-sm text-arc-text-3">No recent executions</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 border-b border-arc-border-1">
            <th className="pb-2 pr-4">ID</th>
            <th className="pb-2 pr-4">Status</th>
            <th className="pb-2 pr-4">Tasks</th>
            <th className="pb-2 pr-4">Summary</th>
            <th className="pb-2">Completed</th>
          </tr>
        </thead>
        <tbody>
          {data.executions.map((ex: any) => (
            <tr key={ex.execution_id} className="border-b border-arc-border-1 last:border-b-0">
              <td className="py-2 pr-4 font-mono text-xs text-arc-text-3">{ex.execution_id?.slice(0, 8)}</td>
              <td className="py-2 pr-4">
                <StatusBadge status={ex.status} />
              </td>
              <td className="py-2 pr-4 text-arc-text-2">{ex.task_count}</td>
              <td className="py-2 pr-4 text-arc-text-2 max-w-xs truncate">{ex.summary ?? '-'}</td>
              <td className="py-2 text-xs text-arc-text-3">{ex.completed_at ? new Date(ex.completed_at).toLocaleTimeString() : '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── Proactive Insights component ─────────────────── */

function ProactiveInsights({ events }: { events: any[] }) {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());

  const insightEvents = events.filter(
    (e) => (e.type === 'insight:generated' || e.type === 'notification:proactive' || e.type === 'alert:intelligence')
      && !dismissed.has(e.timestamp),
  );

  if (insightEvents.length === 0) return null;

  const severityColor: Record<string, string> = {
    critical: 'border-arc-danger bg-arc-danger/5',
    warning: 'border-arc-warning bg-arc-warning/5',
    info: 'border-arc-info bg-arc-info/5',
  };

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Proactive Insights</h2>
      <div className="space-y-2">
        {insightEvents.slice(0, 5).map((ev, i) => {
          const d = ev.data ?? {};
          const sev = d.severity ?? 'info';
          return (
            <div
              key={i}
              className={`flex items-start justify-between p-3 rounded-[var(--arc-radius-button)] border ${severityColor[sev as string] ?? 'border-arc-border-1'}`}
            >
              <div className="flex-1">
                <p className="text-sm font-medium text-arc-text-1">{d.title ?? ev.type}</p>
                <p className="text-xs text-arc-text-2 mt-0.5">{d.detail ?? ''}</p>
              </div>
              <button
                onClick={() => setDismissed((prev) => new Set([...prev, ev.timestamp]))}
                className="text-xs text-arc-text-3 hover:text-arc-text-1 ml-2 shrink-0"
                title="Dismiss"
              >
                &times;
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, string> = {
    completed: 'bg-arc-success/10 text-arc-success border-arc-success/20',
    failed: 'bg-arc-danger/10 text-arc-danger border-arc-danger/20',
    running: 'bg-arc-info/10 text-arc-info border-arc-info/20',
    cancelled: 'bg-arc-warning/10 text-arc-warning border-arc-warning/20',
  };
  const cls = colors[status] ?? 'bg-arc-bg-3 text-arc-text-3 border-arc-border-2';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${cls}`}>
      {status}
    </span>
  );
}
