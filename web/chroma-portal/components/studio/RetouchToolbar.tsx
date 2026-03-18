'use client';

interface RetouchToolbarProps {
  toolType: 'spotHealing' | 'healingBrush';
  brushSize: number;
  onBrushSizeChange: (size: number) => void;
  aligned?: boolean;
  onAlignedChange?: (aligned: boolean) => void;
  hasSource?: boolean;
}

export function RetouchToolbar({
  toolType, brushSize, onBrushSizeChange, aligned, onAlignedChange, hasSource,
}: RetouchToolbarProps) {
  return (
    <div className="flex items-center gap-3 border-b border-arc-border-1 bg-arc-bg-2 px-3 py-1">
      <span className="text-[10px] font-semibold uppercase text-arc-text-3">
        {toolType === 'spotHealing' ? 'Spot Healing' : 'Healing Brush'}
      </span>

      <span className="h-3 w-px bg-arc-border-2" />

      <label className="flex items-center gap-1 text-[10px] text-arc-text-3">
        Size
        <input
          type="number"
          min={1}
          max={500}
          value={brushSize}
          onChange={(e) => onBrushSizeChange(Number(e.target.value))}
          className="w-12 bg-arc-bg-3 border border-arc-border-1 rounded px-1 py-0.5 text-[10px] text-arc-text-1 tabular-nums"
        />
        px
      </label>

      {toolType === 'healingBrush' && onAlignedChange && (
        <>
          <span className="h-3 w-px bg-arc-border-2" />
          <label className="flex items-center gap-1 text-[10px] text-arc-text-3">
            <input
              type="checkbox"
              checked={aligned ?? true}
              onChange={(e) => onAlignedChange(e.target.checked)}
              className="h-3 w-3 rounded accent-[var(--arc-gold-1)]"
            />
            Aligned
          </label>
          <span className={`text-[10px] ${hasSource ? 'text-arc-success' : 'text-arc-text-3'}`}>
            {hasSource ? 'Source set' : 'Alt+click to set source'}
          </span>
        </>
      )}
    </div>
  );
}
