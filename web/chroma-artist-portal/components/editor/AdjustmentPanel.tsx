// web/chroma-artist-portal/components/editor/AdjustmentPanel.tsx
'use client';
import type { AdjustmentType } from '@arc/chroma-engine';
import { CurvesEditor } from './CurvesEditor';
import type { CurvesParams } from '@arc/chroma-engine';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
}

function Slider({ label, value, min, max, step = 1, onChange }: SliderProps) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex justify-between items-center">
        <span className="text-[9px] text-arc-text-3 uppercase tracking-wide">{label}</span>
        <span className="text-[9px] text-arc-text-2 w-10 text-right tabular-nums">
          {Number.isInteger(step) ? value : value.toFixed(2)}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        className="w-full accent-[#67e8f9] h-1"
      />
    </div>
  );
}

interface Props {
  type: AdjustmentType;
  params: Record<string, unknown>;
  onChange: (params: Record<string, unknown>) => void;
}

export function AdjustmentPanel({ type, params, onChange }: Props) {
  function set(key: string, value: unknown) {
    onChange({ ...params, [key]: value });
  }

  if (type === 'levels') {
    const p = params as { blackPoint: number; whitePoint: number; gamma: number; outputBlack: number; outputWhite: number };
    return (
      <div className="flex flex-col gap-3 p-3">
        <Slider label="Black Point" value={p.blackPoint} min={0} max={253} onChange={v => set('blackPoint', v)} />
        <Slider label="White Point" value={p.whitePoint} min={2} max={255} onChange={v => set('whitePoint', v)} />
        <Slider label="Gamma" value={p.gamma} min={0.1} max={10} step={0.01} onChange={v => set('gamma', v)} />
        <Slider label="Output Black" value={p.outputBlack} min={0} max={255} onChange={v => set('outputBlack', v)} />
        <Slider label="Output White" value={p.outputWhite} min={0} max={255} onChange={v => set('outputWhite', v)} />
      </div>
    );
  }

  if (type === 'hue_sat') {
    const p = params as { hue: number; saturation: number; lightness: number };
    return (
      <div className="flex flex-col gap-3 p-3">
        <Slider label="Hue" value={p.hue} min={-180} max={180} onChange={v => set('hue', v)} />
        <Slider label="Saturation" value={p.saturation} min={-100} max={100} onChange={v => set('saturation', v)} />
        <Slider label="Lightness" value={p.lightness} min={-100} max={100} onChange={v => set('lightness', v)} />
      </div>
    );
  }

  if (type === 'brightness_contrast') {
    const p = params as { brightness: number; contrast: number };
    return (
      <div className="flex flex-col gap-3 p-3">
        <Slider label="Brightness" value={p.brightness} min={-150} max={150} onChange={v => set('brightness', v)} />
        <Slider label="Contrast" value={p.contrast} min={-150} max={150} onChange={v => set('contrast', v)} />
      </div>
    );
  }

  if (type === 'color_balance') {
    const p = params as { shadows: [number, number, number]; midtones: [number, number, number]; highlights: [number, number, number] };
    const setChannel = (region: 'shadows' | 'midtones' | 'highlights', ch: 0 | 1 | 2, v: number) => {
      const arr = [...(p[region] as number[])] as [number, number, number];
      arr[ch] = v;
      onChange({ ...params, [region]: arr });
    };
    return (
      <div className="flex flex-col gap-4 p-3">
        {(['shadows', 'midtones', 'highlights'] as const).map(region => (
          <div key={region} className="flex flex-col gap-2">
            <span className="text-[9px] text-arc-text-3 uppercase tracking-wide">{region}</span>
            <Slider label="R" value={p[region][0]} min={-100} max={100} onChange={v => setChannel(region, 0, v)} />
            <Slider label="G" value={p[region][1]} min={-100} max={100} onChange={v => setChannel(region, 1, v)} />
            <Slider label="B" value={p[region][2]} min={-100} max={100} onChange={v => setChannel(region, 2, v)} />
          </div>
        ))}
      </div>
    );
  }

  if (type === 'vibrance') {
    const p = params as { vibrance: number; saturation: number };
    return (
      <div className="flex flex-col gap-3 p-3">
        <Slider label="Vibrance" value={p.vibrance} min={-100} max={100} onChange={v => set('vibrance', v)} />
        <Slider label="Saturation" value={p.saturation} min={-100} max={100} onChange={v => set('saturation', v)} />
      </div>
    );
  }

  if (type === 'curves') {
    return (
      <div className="p-2">
        <CurvesEditor
          params={params as unknown as CurvesParams}
          onChange={p => onChange(p as unknown as Record<string, unknown>)}
        />
      </div>
    );
  }

  return null;
}
