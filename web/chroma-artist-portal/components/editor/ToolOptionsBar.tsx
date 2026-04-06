'use client';
import type { Tool, BrushSettings } from '@/hooks/useEditorState';

interface Props {
  activeTool: Tool;
  brushSettings: BrushSettings;
  onBrushChange: (patch: Partial<BrushSettings>) => void;
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  onChange: (v: number) => void;
}

function Slider({ label, value, min, max, unit = '%', onChange }: SliderProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide w-14 shrink-0">
        {label}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="w-24 accent-[#67e8f9] h-1"
      />
      <span className="text-[0.6rem] text-arc-text-2 w-8 text-right">
        {value}{unit}
      </span>
    </div>
  );
}

export function ToolOptionsBar({ activeTool, brushSettings, onBrushChange }: Props) {
  const showBrush = activeTool === 'brush' || activeTool === 'eraser';

  return (
    <div className="h-9 bg-arc-bg-1 border-b border-arc-border-1 shrink-0 flex items-center px-4 gap-6">
      {showBrush ? (
        <>
          <Slider label="Size" value={brushSettings.size} min={1} max={500} unit="px"
            onChange={v => onBrushChange({ size: v })} />
          <Slider label="Opacity" value={brushSettings.opacity} min={0} max={100}
            onChange={v => onBrushChange({ opacity: v })} />
          <Slider label="Hardness" value={brushSettings.hardness} min={0} max={100}
            onChange={v => onBrushChange({ hardness: v })} />
          <Slider label="Flow" value={brushSettings.flow} min={0} max={100}
            onChange={v => onBrushChange({ flow: v })} />
        </>
      ) : activeTool === 'text' ? (
        <Slider label="Size" value={brushSettings.size} min={8} max={500} unit="px"
          onChange={v => onBrushChange({ size: v })} />
      ) : activeTool === 'marquee' || activeTool === 'lasso' ? (
        <div className="flex items-center gap-2 opacity-40 pointer-events-none">
          {/* feather not yet in BrushSettings — show as disabled placeholder */}
          <span className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide w-14 shrink-0">Feather</span>
          <input type="range" min={0} max={100} value={0} readOnly className="w-24 h-1" />
          <span className="text-[0.6rem] text-arc-text-2 w-8 text-right">0px</span>
        </div>
      ) : (
        <span className="text-[0.6rem] text-arc-text-3">— no options —</span>
      )}
    </div>
  );
}
