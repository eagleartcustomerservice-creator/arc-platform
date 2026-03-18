'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface ScalePanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function ScalePanel({ params, onChange }: ScalePanelProps) {
  const scale = ((params?.scale as number) ?? 1) * 100;
  const offsetX = ((params?.offsetX as number) ?? 0) * 100;
  const offsetY = ((params?.offsetY as number) ?? 0) * 100;

  const emit = (s: number, ox: number, oy: number) => {
    if (s === 100 && ox === 0 && oy === 0) {
      onChange(null);
    } else {
      onChange({ scale: s / 100, offsetX: ox / 100, offsetY: oy / 100 });
    }
  };

  // Maximum pan range depends on zoom level — at 2x you can shift ±50% (half the image)
  const maxPan = Math.max(0, (scale - 100) / 2);

  return (
    <PanelWrapper title="Scale" active={!!params}>
      <RangeSlider
        label="Zoom"
        value={scale}
        min={100}
        max={400}
        step={1}
        unit="%"
        defaultValue={100}
        onChange={(v) => {
          // Clamp offsets if new zoom reduces allowed pan range
          const newMax = Math.max(0, (v - 100) / 2);
          const cx = Math.max(-newMax, Math.min(newMax, offsetX));
          const cy = Math.max(-newMax, Math.min(newMax, offsetY));
          emit(v, cx, cy);
        }}
        onReset={() => emit(100, 0, 0)}
      />
      <RangeSlider
        label="Offset X"
        value={offsetX}
        min={-maxPan}
        max={maxPan}
        step={0.5}
        unit="%"
        defaultValue={0}
        onChange={(v) => emit(scale, v, offsetY)}
        onReset={() => emit(scale, 0, offsetY)}
      />
      <RangeSlider
        label="Offset Y"
        value={offsetY}
        min={-maxPan}
        max={maxPan}
        step={0.5}
        unit="%"
        defaultValue={0}
        onChange={(v) => emit(scale, offsetX, v)}
        onReset={() => emit(scale, offsetX, 0)}
      />
      <div className="flex gap-1 mt-2">
        {[
          { label: '100%', value: 100 },
          { label: '150%', value: 150 },
          { label: '200%', value: 200 },
          { label: '300%', value: 300 },
          { label: '400%', value: 400 },
        ].map((preset) => (
          <button
            key={preset.value}
            type="button"
            onClick={() => emit(preset.value, 0, 0)}
            className={`flex-1 px-1 py-0.5 text-[10px] rounded-[var(--arc-radius-pill)] font-medium transition-colors ${
              scale === preset.value && offsetX === 0 && offsetY === 0
                ? 'bg-arc-gold-1 text-arc-black'
                : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>
    </PanelWrapper>
  );
}
