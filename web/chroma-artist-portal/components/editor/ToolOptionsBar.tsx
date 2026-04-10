// web/chroma-artist-portal/components/editor/ToolOptionsBar.tsx
'use client';
import { useState } from 'react';
import type { Tool, BrushSettings } from '@/hooks/useEditorState';
import { BrushPresetPicker, type PresetItem } from './BrushPresetPicker';
import { GradientEditor } from './GradientEditor';

interface Props {
  activeTool: Tool;
  brushSettings: BrushSettings;
  onBrushChange: (patch: Partial<BrushSettings>) => void;
  presets?: PresetItem[];
  onGradientApply?: (pixels: Uint8Array) => void;
  docWidth?: number;
  docHeight?: number;
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}

function Slider({ label, value, min, max, step = 1, unit = '%', onChange }: SliderProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide w-14 shrink-0">{label}</span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="w-24 accent-[#67e8f9] h-1"
      />
      <span className="text-[0.6rem] text-arc-text-2 w-8 text-right">{value}{unit}</span>
    </div>
  );
}

export function ToolOptionsBar({ activeTool, brushSettings, onBrushChange, presets = [], onGradientApply, docWidth, docHeight }: Props) {
  const [showPresets, setShowPresets] = useState(false);
  const showBrush = activeTool === 'brush' || activeTool === 'eraser';

  return (
    <div className="h-auto min-h-9 bg-arc-bg-1 border-b border-arc-border-1 shrink-0 flex flex-wrap items-center px-4 gap-6 py-1.5">
      {showBrush ? (
        <>
          <div className="relative">
            <button
              onClick={() => setShowPresets(v => !v)}
              className="text-[0.6rem] text-arc-text-2 border border-arc-border-1 rounded px-2 py-0.5 hover:border-[#67e8f9]/40 hover:text-arc-text-1 transition-colors"
            >
              Preset ▾
            </button>
            {showPresets && (
              <BrushPresetPicker
                presets={presets}
                activePresetId={brushSettings.presetId}
                onSelect={p => {
                  try {
                    const parsed = JSON.parse(p.params) as Partial<BrushSettings>;
                    onBrushChange({ ...parsed, presetId: p.preset_id });
                  } catch { onBrushChange({ presetId: p.preset_id }); }
                }}
                onClose={() => setShowPresets(false)}
              />
            )}
          </div>
          <Slider label="Size" value={brushSettings.size} min={1} max={500} unit="px"
            onChange={v => onBrushChange({ size: v })} />
          <Slider label="Opacity" value={brushSettings.opacity} min={0} max={100}
            onChange={v => onBrushChange({ opacity: v })} />
          <Slider label="Hardness" value={brushSettings.hardness} min={0} max={100}
            onChange={v => onBrushChange({ hardness: v })} />
          <Slider label="Flow" value={brushSettings.flow} min={0} max={100}
            onChange={v => onBrushChange({ flow: v })} />
          <Slider label="Aspect" value={Math.round(brushSettings.tipAspect * 100)} min={10} max={100}
            onChange={v => onBrushChange({ tipAspect: v / 100 })} />
          <Slider label="Angle" value={brushSettings.tipAngle} min={0} max={360} unit="°"
            onChange={v => onBrushChange({ tipAngle: v })} />
          <Slider label="Scatter" value={brushSettings.scatter} min={0} max={50} unit="px"
            onChange={v => onBrushChange({ scatter: v })} />
        </>
      ) : activeTool === 'text' ? (
        <Slider label="Size" value={brushSettings.size} min={8} max={500} unit="px"
          onChange={v => onBrushChange({ size: v })} />
      ) : activeTool === 'marquee' || activeTool === 'lasso' ? (
        <div className="flex items-center gap-2 opacity-40 pointer-events-none">
          <span className="text-[0.6rem] text-arc-text-3 uppercase tracking-wide w-14 shrink-0">Feather</span>
          <input type="range" min={0} max={100} value={0} readOnly className="w-24 h-1" />
          <span className="text-[0.6rem] text-arc-text-2 w-8 text-right">0px</span>
        </div>
      ) : activeTool === 'gradient' ? (
        <GradientEditor
          width={docWidth ?? 3000}
          height={docHeight ?? 3000}
          onRasterize={onGradientApply ?? (() => {})}
        />
      ) : (
        <span className="text-[0.6rem] text-arc-text-3">— no options —</span>
      )}
    </div>
  );
}
