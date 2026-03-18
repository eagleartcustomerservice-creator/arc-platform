'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface NoiseReductionPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function NoiseReductionPanel({ params, onChange }: NoiseReductionPanelProps) {
  const luma = (params?.luma as number) ?? 0;
  const chroma = (params?.chroma as number) ?? 0;

  return (
    <PanelWrapper title="Noise Reduction" active={!!params}>
      <RangeSlider
        label="Luminance"
        value={luma}
        min={0}
        max={100}
        defaultValue={0}
        onChange={(v) => onChange({ luma: v, chroma })}
        onReset={() => onChange(null)}
      />
      <RangeSlider
        label="Chroma"
        value={chroma}
        min={0}
        max={100}
        defaultValue={0}
        onChange={(v) => onChange({ luma, chroma: v })}
      />
    </PanelWrapper>
  );
}
