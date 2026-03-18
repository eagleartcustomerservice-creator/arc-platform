'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface RotatePanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function RotatePanel({ params, onChange }: RotatePanelProps) {
  const degrees = (params?.degrees as number) ?? 0;

  return (
    <PanelWrapper title="Rotate" active={!!params}>
      <RangeSlider
        label="Degrees"
        value={degrees}
        min={-180}
        max={180}
        step={0.5}
        unit={'\u00B0'}
        defaultValue={0}
        onChange={(v) => onChange({ degrees: v })}
        onReset={() => onChange(null)}
      />
      <div className="flex gap-1 mt-2">
        {[
          { label: '-90\u00B0', value: -90 },
          { label: '-45\u00B0', value: -45 },
          { label: '0\u00B0', value: 0 },
          { label: '+45\u00B0', value: 45 },
          { label: '+90\u00B0', value: 90 },
        ].map((preset) => (
          <button
            key={preset.value}
            type="button"
            onClick={() => onChange(preset.value === 0 ? null : { degrees: preset.value })}
            className={`flex-1 px-1 py-0.5 text-[10px] rounded-[var(--arc-radius-pill)] font-medium transition-colors ${
              degrees === preset.value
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
