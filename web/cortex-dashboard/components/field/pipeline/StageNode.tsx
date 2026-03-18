'use client';

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { motion } from 'framer-motion';
import type { StageNodeData } from './usePipelineData';

const STATUS_STYLES = {
  pending:  { bg: 'var(--arc-bg-3)', text: 'var(--arc-text-3)', fill: 'transparent' },
  active:   { bg: 'var(--arc-bg-2)', text: 'var(--arc-gold-1)', fill: 'var(--arc-gold-dim)' },
  complete: { bg: 'var(--arc-bg-2)', text: 'var(--arc-gold-1)', fill: 'var(--arc-gold-1)' },
  failed:   { bg: 'var(--arc-bg-2)', text: 'var(--arc-danger)', fill: 'var(--arc-danger)' },
};

function StageNodeComponent({ data }: NodeProps) {
  const d = data as unknown as StageNodeData;
  const style = STATUS_STYLES[d.status];

  return (
    <div
      className="relative w-[60px] h-[44px] rounded-[var(--arc-radius-button)] border overflow-hidden"
      style={{
        background: style.bg,
        borderColor: d.status === 'active' ? 'var(--arc-gold-border)' : 'var(--arc-border-1)',
      }}
    >
      {/* Progress fill */}
      <motion.div
        className="absolute inset-0 rounded-[var(--arc-radius-button)]"
        style={{ background: style.fill, opacity: d.status === 'complete' ? 0.15 : 0.3 }}
        initial={{ width: '0%' }}
        animate={{ width: `${d.progress}%` }}
        transition={{ type: 'spring', stiffness: 80 }}
      />

      {/* Label */}
      <div className="relative z-10 flex items-center justify-center h-full">
        <span
          className="text-[8px] font-semibold uppercase tracking-wider"
          style={{ color: style.text }}
        >
          {d.label}
        </span>
      </div>

      {/* Complete checkmark */}
      {d.status === 'complete' && (
        <motion.div
          className="absolute top-0.5 right-0.5 w-3 h-3 flex items-center justify-center"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 300, delay: 0.1 }}
        >
          <svg width="8" height="8" viewBox="0 0 8 8">
            <path d="M1.5 4L3.5 6L6.5 2" fill="none" stroke="var(--arc-gold-1)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </motion.div>
      )}

      {/* Failed X */}
      {d.status === 'failed' && (
        <motion.div
          className="absolute top-0.5 right-0.5 w-3 h-3 flex items-center justify-center"
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
        >
          <svg width="8" height="8" viewBox="0 0 8 8">
            <path d="M2 2L6 6M6 2L2 6" fill="none" stroke="var(--arc-danger)" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </motion.div>
      )}

      <Handle type="target" position={Position.Left} className="!w-0 !h-0 !border-0 !bg-transparent" />
      <Handle type="source" position={Position.Right} className="!w-0 !h-0 !border-0 !bg-transparent" />
    </div>
  );
}

export const StageNode = memo(StageNodeComponent);
