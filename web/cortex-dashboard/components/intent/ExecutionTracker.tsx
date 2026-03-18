'use client';

import { motion } from 'framer-motion';
import type { ExecutionState, IntentPhase } from './useIntentEngine';

interface ExecutionTrackerProps {
  execution: ExecutionState | null;
  phase: IntentPhase;
}

const STATUS_ICON: Record<string, { icon: string; color: string }> = {
  pending: { icon: '○', color: 'var(--arc-text-3)' },
  running: { icon: '◉', color: 'var(--arc-gold-1)' },
  completed: { icon: '✓', color: 'var(--arc-success)' },
  failed: { icon: '✕', color: 'var(--arc-danger)' },
};

export function ExecutionTracker({ execution, phase }: ExecutionTrackerProps) {
  if (!execution) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <p className="text-xs text-arc-text-3">No active execution</p>
          <p className="text-[10px] text-arc-text-3 mt-1">Deploy a strategy to begin</p>
        </div>
      </div>
    );
  }

  const isComplete = phase === 'complete';

  return (
    <div className="flex flex-col gap-4 p-4">
      {/* Progress bar */}
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Progress</span>
          <span className="text-xs font-mono font-semibold tabular-nums text-arc-gold-1">
            {Math.round(execution.progress)}%
          </span>
        </div>
        <div className="h-2 rounded-full bg-arc-bg-3 overflow-hidden">
          <motion.div
            className="h-full rounded-full"
            style={{ background: isComplete ? 'var(--arc-success)' : 'var(--arc-gold-1)' }}
            initial={{ width: '0%' }}
            animate={{ width: `${execution.progress}%` }}
            transition={{ type: 'spring', stiffness: 60 }}
          />
        </div>
      </div>

      {/* Status badge */}
      <div className="flex items-center gap-2">
        <span className="text-[10px] text-arc-text-3">Status</span>
        <span
          className="inline-flex items-center rounded-[var(--arc-radius-pill)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
          style={{
            color: STATUS_ICON[execution.status]?.color ?? 'var(--arc-text-2)',
            background: `color-mix(in srgb, ${STATUS_ICON[execution.status]?.color ?? 'var(--arc-text-2)'} 12%, transparent)`,
          }}
        >
          {execution.status}
        </span>
      </div>

      {/* Subtask breakdown */}
      <div>
        <h4 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-2">Steps</h4>
        <ol className="space-y-2">
          {execution.subtasks.map((subtask, i) => {
            const si = STATUS_ICON[subtask.status] ?? STATUS_ICON.pending;
            return (
              <motion.li
                key={subtask.id}
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.05 }}
                className="flex items-center gap-2"
              >
                <span className="text-sm" style={{ color: si.color }}>{si.icon}</span>
                <span className={`flex-1 text-xs ${subtask.status === 'completed' ? 'text-arc-text-2 line-through' : 'text-arc-text-1'}`}>
                  {subtask.name}
                </span>
                {subtask.agent && (
                  <span className="text-[9px] text-arc-text-3 font-mono">{subtask.agent}</span>
                )}
              </motion.li>
            );
          })}
        </ol>
      </div>

      {/* Goal ID */}
      <div className="mt-auto pt-3 border-t border-arc-border-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-arc-text-3">Goal</span>
          <span className="text-[10px] font-mono text-arc-text-2">{execution.goal_id}</span>
        </div>
      </div>
    </div>
  );
}
