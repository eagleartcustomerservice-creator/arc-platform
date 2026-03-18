'use client';

import { useState, useCallback } from 'react';
import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface DustScratchesPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function DustScratchesPanel({ params, onChange }: DustScratchesPanelProps) {
  const [radius, setRadius] = useState((params?.radius as number) ?? 1);
  const [threshold, setThreshold] = useState((params?.threshold as number) ?? 128);

  const handleApply = useCallback(() => {
    onChange({ radius, threshold });
  }, [radius, threshold, onChange]);

  const handleReset = useCallback(() => {
    setRadius(1);
    setThreshold(128);
    onChange(null);
  }, [onChange]);

  return (
    <PanelWrapper title="Dust & Scratches" active={!!params}>
      <RangeSlider
        label="Radius"
        value={radius}
        min={1}
        max={10}
        step={1}
        defaultValue={1}
        onChange={setRadius}
      />
      <RangeSlider
        label="Threshold"
        value={threshold}
        min={0}
        max={255}
        step={1}
        defaultValue={128}
        onChange={setThreshold}
      />
      <div className="flex items-center gap-2 pt-1">
        <button
          onClick={handleApply}
          className="flex-1 rounded-[var(--arc-radius-button)] bg-arc-gold-dim border border-arc-gold-border px-3 py-1.5 text-[11px] font-semibold text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-black transition-colors"
        >
          Apply
        </button>
        <button
          onClick={handleReset}
          className="flex-1 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 px-3 py-1.5 text-[11px] font-semibold text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1 transition-colors"
        >
          Reset
        </button>
      </div>
    </PanelWrapper>
  );
}
