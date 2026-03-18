'use client';

import type { BlendMode } from '../../lib/paint/BrushPresets';
import { BLEND_MODE_LABELS } from '../../lib/paint/BrushPresets';

interface BrushOptionsBarProps {
  size: number;
  onSizeChange: (size: number) => void;
  hardness: number;
  onHardnessChange: (hardness: number) => void;
  opacity: number;
  onOpacityChange: (opacity: number) => void;
  flow: number;
  onFlowChange: (flow: number) => void;
  blendMode: BlendMode;
  onBlendModeChange: (mode: BlendMode) => void;
}

export function BrushOptionsBar({
  size, onSizeChange,
  hardness, onHardnessChange,
  opacity, onOpacityChange,
  flow, onFlowChange,
  blendMode, onBlendModeChange,
}: BrushOptionsBarProps) {
  return (
    <div className="flex items-center gap-3 border-b border-arc-border-1 bg-arc-bg-2 px-3 py-1">
      {/* Size */}
      <label className="flex items-center gap-1 text-[10px] text-arc-text-3">
        Size
        <input
          type="number"
          min={1}
          max={500}
          value={size}
          onChange={(e) => onSizeChange(Number(e.target.value))}
          className="w-12 bg-arc-bg-3 border border-arc-border-1 rounded px-1 py-0.5 text-[10px] text-arc-text-1 tabular-nums"
        />
        px
      </label>

      {/* Hardness */}
      <label className="flex items-center gap-1 text-[10px] text-arc-text-3">
        Hardness
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(hardness * 100)}
          onChange={(e) => onHardnessChange(Number(e.target.value) / 100)}
          className="w-14 h-1 accent-[var(--arc-gold-1)]"
        />
        <span className="w-6 text-right tabular-nums">{Math.round(hardness * 100)}%</span>
      </label>

      <span className="h-3 w-px bg-arc-border-2" />

      {/* Opacity */}
      <label className="flex items-center gap-1 text-[10px] text-arc-text-3">
        Opacity
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(opacity * 100)}
          onChange={(e) => onOpacityChange(Number(e.target.value) / 100)}
          className="w-14 h-1 accent-[var(--arc-gold-1)]"
        />
        <span className="w-6 text-right tabular-nums">{Math.round(opacity * 100)}%</span>
      </label>

      {/* Flow */}
      <label className="flex items-center gap-1 text-[10px] text-arc-text-3">
        Flow
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(flow * 100)}
          onChange={(e) => onFlowChange(Number(e.target.value) / 100)}
          className="w-14 h-1 accent-[var(--arc-gold-1)]"
        />
        <span className="w-6 text-right tabular-nums">{Math.round(flow * 100)}%</span>
      </label>

      <span className="h-3 w-px bg-arc-border-2" />

      {/* Blend Mode */}
      <select
        value={blendMode}
        onChange={(e) => onBlendModeChange(e.target.value as BlendMode)}
        className="bg-arc-bg-3 border border-arc-border-1 rounded px-1.5 py-0.5 text-[10px] text-arc-text-1"
      >
        {(Object.entries(BLEND_MODE_LABELS) as Array<[BlendMode, string]>).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
    </div>
  );
}
