'use client';

import { motion } from 'framer-motion';
import { MiniBar } from '@arc/shared/components/Chart';
import type { WorkflowExecution } from '../useGridData';

interface ActiveExecutionsProps {
  executions: WorkflowExecution[];
}

const STATUS_COLORS: Record<string, string> = {
  running: 'var(--arc-gold-1)',
  completed: 'var(--arc-success)',
  failed: 'var(--arc-danger)',
  pending: 'var(--arc-text-3)',
};

export function ActiveExecutions({ executions }: ActiveExecutionsProps) {
  if (executions.length === 0) {
    return (
      <div className="flex items-center justify-center h-full">
        <p className="text-xs text-arc-text-3">No active executions</p>
      </div>
    );
  }

  return (
    <div className="space-y-2 p-3">
      {executions.map((exec, i) => (
        <motion.div
          key={exec.id}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05 }}
          className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 p-3"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-arc-text-1 truncate">
              {exec.workflow_name || exec.workflow_id}
            </span>
            <span
              className="text-[9px] font-semibold uppercase rounded-[var(--arc-radius-pill)] px-2 py-0.5"
              style={{
                color: STATUS_COLORS[exec.status] ?? STATUS_COLORS.pending,
                background: `color-mix(in srgb, ${STATUS_COLORS[exec.status] ?? STATUS_COLORS.pending} 12%, transparent)`,
              }}
            >
              {exec.status}
            </span>
          </div>
          <MiniBar value={exec.progress ?? 0} max={100} color={STATUS_COLORS[exec.status] ?? 'var(--arc-text-3)'} height={3} />
          <div className="flex items-center justify-between mt-1.5">
            <span className="text-[9px] text-arc-text-3 font-mono">{exec.id.slice(0, 12)}</span>
            <span className="text-[9px] text-arc-text-3">
              {exec.steps?.filter((s) => s.status === 'completed').length ?? 0}/{exec.steps?.length ?? 0} steps
            </span>
          </div>
        </motion.div>
      ))}
    </div>
  );
}
