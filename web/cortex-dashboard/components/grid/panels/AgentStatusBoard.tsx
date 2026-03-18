'use client';

import type { AgentInfo } from '../useGridData';

interface AgentStatusBoardProps {
  agents: AgentInfo[];
}

const TYPE_COLORS: Record<string, string> = {
  classifier: 'var(--arc-info)',
  planner: 'var(--arc-gold-1)',
  executor: 'var(--arc-success)',
  monitor: 'var(--arc-warning)',
  analyst: 'var(--arc-text-2)',
};

export function AgentStatusBoard({ agents }: AgentStatusBoardProps) {
  if (agents.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-xs text-arc-text-3">No agents in pool</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2 p-3">
      {agents.map((agent) => {
        const color = TYPE_COLORS[agent.type] ?? TYPE_COLORS.analyst;
        const utilization = agent.capacity > 0 ? (agent.active_tasks / agent.capacity) * 100 : 0;
        const isActive = agent.status === 'active' || agent.active_tasks > 0;

        return (
          <div
            key={agent.agent_id}
            className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 p-2.5"
          >
            <div className="flex items-center gap-1.5 mb-1.5">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ background: isActive ? color : 'var(--arc-text-3)' }}
              />
              <span className="text-[10px] font-semibold capitalize text-arc-text-1 truncate">{agent.type}</span>
            </div>
            <div className="h-1.5 rounded-full bg-arc-bg-1 overflow-hidden mb-1">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${utilization}%`, background: color }}
              />
            </div>
            <span className="text-[9px] text-arc-text-3">
              {agent.active_tasks}/{agent.capacity}
            </span>
          </div>
        );
      })}
    </div>
  );
}
