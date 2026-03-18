'use client';

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { motion } from 'framer-motion';

export interface WorkflowStepData {
  label: string;
  status: 'pending' | 'active' | 'complete' | 'failed';
  agent?: string;
  duration?: string;
  [key: string]: unknown;
}

const STATUS_STYLES = {
  pending:  { bg: 'var(--arc-bg-3)', border: 'var(--arc-border-1)', text: 'var(--arc-text-3)', icon: '○' },
  active:   { bg: 'var(--arc-bg-2)', border: 'var(--arc-gold-border)', text: 'var(--arc-gold-1)', icon: '◉' },
  complete: { bg: 'var(--arc-bg-2)', border: 'var(--arc-success)', text: 'var(--arc-success)', icon: '✓' },
  failed:   { bg: 'var(--arc-bg-2)', border: 'var(--arc-danger)', text: 'var(--arc-danger)', icon: '✕' },
};

function WorkflowStepNodeComponent({ data }: NodeProps) {
  const d = data as unknown as WorkflowStepData;
  const style = STATUS_STYLES[d.status];

  return (
    <div
      className="relative w-[90px] rounded-[var(--arc-radius-button)] border overflow-hidden"
      style={{ background: style.bg, borderColor: style.border }}
    >
      {/* Active pulse ring */}
      {d.status === 'active' && (
        <motion.div
          className="absolute inset-0 rounded-[var(--arc-radius-button)] border-2"
          style={{ borderColor: 'var(--arc-gold-1)' }}
          animate={{ opacity: [0.6, 0, 0.6] }}
          transition={{ duration: 2, repeat: Infinity }}
        />
      )}

      <div className="relative z-10 px-2 py-2">
        <div className="flex items-center gap-1 mb-1">
          <span className="text-[10px]" style={{ color: style.text }}>{style.icon}</span>
          <span className="text-[9px] font-semibold uppercase tracking-wider truncate" style={{ color: style.text }}>
            {d.label}
          </span>
        </div>
        {d.agent && (
          <span className="block text-[8px] font-mono text-arc-text-3 truncate">{d.agent}</span>
        )}
        {d.duration && (
          <span className="block text-[8px] font-mono text-arc-text-3">{d.duration}</span>
        )}
      </div>

      <Handle type="target" position={Position.Left} className="!w-0 !h-0 !border-0 !bg-transparent" />
      <Handle type="source" position={Position.Right} className="!w-0 !h-0 !border-0 !bg-transparent" />
    </div>
  );
}

export const WorkflowStepNode = memo(WorkflowStepNodeComponent);
