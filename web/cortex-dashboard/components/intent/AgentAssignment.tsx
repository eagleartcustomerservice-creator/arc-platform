'use client';

import { motion } from 'framer-motion';

interface AgentData {
  agent_id: string;
  type: string;
  status: string;
  active_tasks: number;
  capacity: number;
}

interface AgentAssignmentProps {
  agents: AgentData[];
}

const TYPE_COLORS: Record<string, string> = {
  classifier: 'var(--arc-info)',
  planner: 'var(--arc-gold-1)',
  executor: 'var(--arc-success)',
  monitor: 'var(--arc-warning)',
  analyst: 'var(--arc-text-2)',
};

export function AgentAssignment({ agents }: AgentAssignmentProps) {
  if (agents.length === 0) {
    return (
      <div className="p-4">
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Agents</h4>
        <p className="text-xs text-arc-text-3">No agents dispatched</p>
      </div>
    );
  }

  return (
    <div className="p-4">
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Dispatched Agents</h4>
      <div className="space-y-2">
        {agents.map((agent, i) => {
          const color = TYPE_COLORS[agent.type] ?? TYPE_COLORS.analyst;
          const utilization = agent.capacity > 0 ? (agent.active_tasks / agent.capacity) * 100 : 0;
          return (
            <motion.div
              key={agent.agent_id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.05 }}
              className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 p-2.5"
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ background: agent.status === 'active' ? color : 'var(--arc-text-3)' }}
                  />
                  <span className="text-[11px] font-semibold capitalize text-arc-text-1">{agent.type}</span>
                </div>
                <span className="text-[9px] font-mono text-arc-text-3">{agent.agent_id.slice(0, 8)}</span>
              </div>
              <div className="h-1 rounded-full bg-arc-bg-1 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${utilization}%`, background: color }}
                />
              </div>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[9px] text-arc-text-3">{agent.active_tasks}/{agent.capacity} tasks</span>
                <span className="text-[9px] text-arc-text-3 capitalize">{agent.status}</span>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
