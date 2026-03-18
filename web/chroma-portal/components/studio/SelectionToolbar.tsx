'use client';

import type { SelectionMode } from '../../lib/selection/SelectionMask';

interface SelectionToolbarProps {
  mode: SelectionMode;
  onModeChange: (mode: SelectionMode) => void;
  feather: number;
  onFeatherChange: (feather: number) => void;
  antiAlias: boolean;
  onAntiAliasChange: (antiAlias: boolean) => void;
  tolerance?: number;
  onToleranceChange?: (tolerance: number) => void;
  showTolerance?: boolean;
}

const MODES: Array<{ value: SelectionMode; label: string }> = [
  { value: 'new', label: 'New' },
  { value: 'add', label: 'Add' },
  { value: 'subtract', label: 'Sub' },
  { value: 'intersect', label: 'Int' },
];

export function SelectionToolbar({
  mode,
  onModeChange,
  feather,
  onFeatherChange,
  antiAlias,
  onAntiAliasChange,
  tolerance,
  onToleranceChange,
  showTolerance = false,
}: SelectionToolbarProps) {
  return (
    <div className="flex items-center gap-3 border-b border-arc-border-1 bg-arc-bg-2 px-3 py-1">
      {/* Selection mode */}
      <div className="flex gap-0.5">
        {MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            onClick={() => onModeChange(m.value)}
            className={`px-2 py-0.5 text-[10px] font-medium rounded transition-colors ${
              mode === m.value
                ? 'bg-arc-gold-1 text-arc-black'
                : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      <span className="h-3 w-px bg-arc-border-2" />

      {/* Feather */}
      <label className="flex items-center gap-1 text-[10px] text-arc-text-3">
        Feather
        <input
          type="number"
          min={0}
          max={100}
          value={feather}
          onChange={(e) => onFeatherChange(Number(e.target.value))}
          className="w-10 bg-arc-bg-3 border border-arc-border-1 rounded px-1 py-0.5 text-[10px] text-arc-text-1 tabular-nums"
        />
        px
      </label>

      {/* Anti-alias */}
      <label className="flex items-center gap-1 text-[10px] text-arc-text-3">
        <input
          type="checkbox"
          checked={antiAlias}
          onChange={(e) => onAntiAliasChange(e.target.checked)}
          className="h-3 w-3 rounded accent-[var(--arc-gold-1)]"
        />
        Anti-alias
      </label>

      {/* Tolerance (for magic wand) */}
      {showTolerance && onToleranceChange && (
        <>
          <span className="h-3 w-px bg-arc-border-2" />
          <label className="flex items-center gap-1 text-[10px] text-arc-text-3">
            Tolerance
            <input
              type="number"
              min={0}
              max={255}
              value={tolerance ?? 32}
              onChange={(e) => onToleranceChange(Number(e.target.value))}
              className="w-10 bg-arc-bg-3 border border-arc-border-1 rounded px-1 py-0.5 text-[10px] text-arc-text-1 tabular-nums"
            />
          </label>
        </>
      )}
    </div>
  );
}
