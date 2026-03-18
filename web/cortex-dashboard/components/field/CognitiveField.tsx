'use client';

import { useCallback, useEffect, useMemo } from 'react';
import { usePolling } from '@/hooks/usePolling';
import { useEventStream, type CortexEvent } from '@arc/shared/hooks/useEventStream';
import { api } from '@arc/shared/lib/api-client';
import { FieldHeader } from './FieldHeader';
import { AgentConstellation } from './constellation/AgentConstellation';
import { ExecutionPipeline } from './pipeline/ExecutionPipeline';
import { EconomicStrip } from './economic/EconomicStrip';

export function CognitiveField() {
  /* ── Data polling ───────────────────────────────────────── */
  const { data: orchStats, refresh: refreshOrch } = usePolling(
    () => api.cortex.orchestrationStats(),
    5000,
  );
  const { data: activeTasks, refresh: refreshTasks } = usePolling(
    () => api.cortex.tasksActive(),
    3000,
  );
  const { data: goalsSummary, refresh: refreshGoals } = usePolling(
    () => api.cortex.goalsSummary(),
    10000,
  );
  const { data: learningStats } = usePolling(
    () => api.cortex.learningStats(),
    15000,
  );

  /* ── SSE ────────────────────────────────────────────────── */
  const { latest, connected } = useEventStream();

  // Dispatch-triggered flash tracking
  useEffect(() => {
    if (!latest) return;
    const t = latest.type;
    if (t === 'agent:dispatched') refreshOrch();
    if (t === 'task:completed' || t === 'task:failed') refreshTasks();
    if (t === 'goal:progress' || t === 'goal:completed') refreshGoals();
  }, [latest, refreshOrch, refreshTasks, refreshGoals]);

  /* ── Derived counts ─────────────────────────────────────── */
  const agents = useMemo(() => {
    if (!orchStats) return [];
    const pool = (orchStats as Record<string, unknown>)?.agent_pool;
    if (!Array.isArray(pool)) return [];
    return pool as Array<{ agent_id: string; type: string; status: string; active_tasks: number; capacity: number }>;
  }, [orchStats]);

  const activeAgentCount = agents.filter((a) => a.status === 'active' || a.active_tasks > 0).length;

  const executions = useMemo(() => {
    if (!activeTasks) return [];
    const execs = (activeTasks as Record<string, unknown>)?.executions;
    return Array.isArray(execs) ? execs : [];
  }, [activeTasks]);

  const activeTaskCount = executions.length;

  return (
    <div className="flex flex-col h-full w-full bg-arc-bg-1 overflow-hidden">
      <FieldHeader
        sseConnected={connected}
        activeTaskCount={activeTaskCount}
        activeAgentCount={activeAgentCount}
      />

      {/* Main viewport: constellation + pipeline side-by-side */}
      <div className="flex-1 flex gap-3 p-3 min-h-0 overflow-hidden">
        {/* Agent Constellation — left/center hero */}
        <div className="flex-1 min-w-0">
          <AgentConstellation
            agents={agents}
            latestEvent={latest}
          />
        </div>

        {/* Execution Pipeline — right panel */}
        <div className="w-[420px] shrink-0 min-h-0">
          <ExecutionPipeline
            executions={executions}
            latestEvent={latest}
          />
        </div>
      </div>

      {/* Economic Strip — bottom dock */}
      <EconomicStrip
        goalsSummary={goalsSummary}
        activeTasks={activeTasks}
        orchStats={orchStats}
        learningStats={learningStats}
      />
    </div>
  );
}
