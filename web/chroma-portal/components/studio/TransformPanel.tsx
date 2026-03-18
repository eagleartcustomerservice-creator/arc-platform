'use client';

import type { TransformState } from '../../lib/transform/FreeTransform';

interface TransformPanelProps {
  state: TransformState;
  onUpdate: (updates: Partial<TransformState>) => void;
  onApply: () => void;
  onCancel: () => void;
}

export function TransformPanel({ state, onUpdate, onApply, onCancel }: TransformPanelProps) {
  return (
    <div className="border-b border-arc-border-1 bg-arc-bg-2 px-3 py-2">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-bold uppercase tracking-widest text-arc-text-3">Transform</span>
        <div className="flex gap-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-2 py-0.5 text-[10px] rounded bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onApply}
            className="px-2 py-0.5 text-[10px] rounded bg-arc-gold-1 text-arc-black font-medium"
          >
            Apply
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {/* Position */}
        <div className="space-y-0.5">
          <label className="text-[9px] uppercase text-arc-text-3 font-medium">X</label>
          <input
            type="number"
            value={Math.round(state.x)}
            onChange={(e) => onUpdate({ x: Number(e.target.value) })}
            className="w-full px-1.5 py-0.5 text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded text-arc-text-1 tabular-nums"
          />
        </div>
        <div className="space-y-0.5">
          <label className="text-[9px] uppercase text-arc-text-3 font-medium">Y</label>
          <input
            type="number"
            value={Math.round(state.y)}
            onChange={(e) => onUpdate({ y: Number(e.target.value) })}
            className="w-full px-1.5 py-0.5 text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded text-arc-text-1 tabular-nums"
          />
        </div>

        {/* Size */}
        <div className="space-y-0.5">
          <label className="text-[9px] uppercase text-arc-text-3 font-medium">W</label>
          <input
            type="number"
            value={Math.round(state.width)}
            onChange={(e) => onUpdate({ width: Number(e.target.value) })}
            className="w-full px-1.5 py-0.5 text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded text-arc-text-1 tabular-nums"
          />
        </div>
        <div className="space-y-0.5">
          <label className="text-[9px] uppercase text-arc-text-3 font-medium">H</label>
          <input
            type="number"
            value={Math.round(state.height)}
            onChange={(e) => onUpdate({ height: Number(e.target.value) })}
            className="w-full px-1.5 py-0.5 text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded text-arc-text-1 tabular-nums"
          />
        </div>

        {/* Rotation */}
        <div className="space-y-0.5">
          <label className="text-[9px] uppercase text-arc-text-3 font-medium">Rotation</label>
          <input
            type="number"
            value={Math.round(state.rotation * 10) / 10}
            step={0.5}
            onChange={(e) => onUpdate({ rotation: Number(e.target.value) })}
            className="w-full px-1.5 py-0.5 text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded text-arc-text-1 tabular-nums"
          />
        </div>

        {/* Skew */}
        <div className="space-y-0.5">
          <label className="text-[9px] uppercase text-arc-text-3 font-medium">Skew</label>
          <input
            type="number"
            value={Math.round(state.skewX * 10) / 10}
            step={0.5}
            onChange={(e) => onUpdate({ skewX: Number(e.target.value) })}
            className="w-full px-1.5 py-0.5 text-[10px] bg-arc-bg-3 border border-arc-border-1 rounded text-arc-text-1 tabular-nums"
          />
        </div>
      </div>
    </div>
  );
}
