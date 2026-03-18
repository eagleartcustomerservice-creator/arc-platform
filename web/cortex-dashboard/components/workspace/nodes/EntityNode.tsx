'use client';

import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { GraphNodeData } from '../useGraphData';

const TYPE_COLORS: Record<string, string> = {
  artist: '#D4A843',
  artwork: '#4A9EBF',
  institution: '#4ABF7A',
  gallery: '#4ABF7A',
  score: '#BF8F4A',
  person: '#A34ABF',
  default: '#888888',
};

function EntityNodeComponent({ data, selected }: NodeProps) {
  const d = data as unknown as GraphNodeData;
  const color = TYPE_COLORS[d.type] ?? TYPE_COLORS.default;

  return (
    <div
      className="relative group cursor-pointer"
      style={{ filter: selected ? `drop-shadow(0 0 8px ${color})` : undefined }}
    >
      {/* Glow ring for selected */}
      {selected && (
        <div
          className="absolute -inset-1 rounded-full opacity-30"
          style={{ background: color, filter: 'blur(6px)' }}
        />
      )}

      {/* Node body */}
      <div
        className="relative w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center"
        style={{
          borderColor: color,
          background: `color-mix(in srgb, ${color} 15%, var(--arc-bg-2))`,
        }}
      >
        {/* Type badge */}
        <span
          className="text-[8px] font-bold uppercase tracking-wider"
          style={{ color }}
        >
          {d.type.slice(0, 3)}
        </span>
        {d.degree !== undefined && (
          <span className="text-[7px] text-arc-text-3 font-mono">{d.degree}</span>
        )}
      </div>

      {/* Label */}
      <div className="absolute -bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap">
        <span className="text-[9px] text-arc-text-2 font-medium bg-arc-bg-1/80 px-1 rounded">
          {d.label.length > 16 ? d.label.slice(0, 14) + '...' : d.label}
        </span>
      </div>

      <Handle type="target" position={Position.Left} className="!w-0 !h-0 !border-0 !bg-transparent" />
      <Handle type="source" position={Position.Right} className="!w-0 !h-0 !border-0 !bg-transparent" />
    </div>
  );
}

export const EntityNode = memo(EntityNodeComponent);
