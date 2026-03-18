'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface GrainPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function GrainPanel({ params, onChange }: GrainPanelProps) {
  const amount = (params?.amount as number) ?? 0;
  const size = (params?.size as number) ?? 25;
  const roughness = (params?.roughness as number) ?? 50;

  const update = (key: string, value: number) => {
    onChange({ ...params, [key]: value });
  };

  return (
    <PanelWrapper title="Grain" active={!!params}>
      <RangeSlider
        label="Amount"
        value={amount}
        min={0}
        max={100}
        defaultValue={0}
        onChange={(v) => update('amount', v)}
        onReset={() => onChange(null)}
      />
      <RangeSlider
        label="Size"
        value={size}
        min={0}
        max={100}
        defaultValue={25}
        onChange={(v) => update('size', v)}
      />
      <RangeSlider
        label="Roughness"
        value={roughness}
        min={0}
        max={100}
        defaultValue={50}
        onChange={(v) => update('roughness', v)}
      />
    </PanelWrapper>
  );
}
