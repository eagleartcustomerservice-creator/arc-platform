'use client';

import { useState, useEffect } from 'react';
import { useEventStream } from '@arc/shared/hooks/useEventStream';
import { useGridData } from './useGridData';
import { GridHeader } from './GridHeader';
import { WorkflowPipeline } from './WorkflowPipeline';
import { ActiveExecutions } from './panels/ActiveExecutions';
import { AgentStatusBoard } from './panels/AgentStatusBoard';
import { AuditTrail } from './panels/AuditTrail';
import { WorkflowCatalog } from './panels/WorkflowCatalog';

type RightTab = 'active' | 'agents' | 'catalog';

export function ExecutionGrid() {
  const [rightTab, setRightTab] = useState<RightTab>('active');
  const { executions, agents, auditEvents, workflows, refreshExecutions, refreshOrch, refreshAudit } = useGridData();

  const { latest, connected } = useEventStream();

  // SSE-driven refreshes
  useEffect(() => {
    if (!latest) return;
    const t = latest.type;
    if (t === 'task:completed' || t === 'task:failed') {
      refreshExecutions();
      refreshAudit();
    }
    if (t === 'agent:dispatched') refreshOrch();
  }, [latest, refreshExecutions, refreshOrch, refreshAudit]);

  const activeWorkflows = executions.filter((e) => e.status === 'running' || e.status === 'active').length;
  const activeAgents = agents.filter((a) => a.status === 'active' || a.active_tasks > 0).length;

  const tabs: { key: RightTab; label: string }[] = [
    { key: 'active', label: 'Active' },
    { key: 'agents', label: 'Agents' },
    { key: 'catalog', label: 'Catalog' },
  ];

  return (
    <div className="flex flex-col h-full w-full bg-arc-bg-1 overflow-hidden">
      <GridHeader
        activeWorkflows={activeWorkflows}
        totalAgents={agents.length}
        activeAgents={activeAgents}
        executionCount={executions.length}
        sseConnected={connected}
      />

      {/* Main split: pipeline + tabbed panel */}
      <div className="flex-1 flex gap-3 p-3 min-h-0 overflow-hidden">
        {/* Workflow Pipeline */}
        <div className="flex-[3] rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/60 overflow-hidden min-w-0">
          <WorkflowPipeline executions={executions} />
        </div>

        {/* Right tabbed panel */}
        <div className="flex-[2] flex flex-col rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/60 overflow-hidden min-w-0">
          {/* Tab bar */}
          <div className="flex border-b border-arc-border-1 shrink-0">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setRightTab(tab.key)}
                className={[
                  'flex-1 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider transition-colors',
                  rightTab === tab.key
                    ? 'text-arc-gold-1 border-b-2 border-arc-gold-1 bg-arc-gold-dim/20'
                    : 'text-arc-text-3 hover:text-arc-text-2',
                ].join(' ')}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto min-h-0">
            {rightTab === 'active' && <ActiveExecutions executions={executions} />}
            {rightTab === 'agents' && <AgentStatusBoard agents={agents} />}
            {rightTab === 'catalog' && <WorkflowCatalog workflows={workflows} onLaunched={refreshExecutions} />}
          </div>
        </div>
      </div>

      {/* Audit Trail dock */}
      <div className="h-[88px] shrink-0 border-t border-arc-border-1 bg-arc-bg-1/60">
        <div className="px-4 pt-2 pb-0">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Audit Trail</span>
        </div>
        <AuditTrail events={auditEvents} />
      </div>
    </div>
  );
}
