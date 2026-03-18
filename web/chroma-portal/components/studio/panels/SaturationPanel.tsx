'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface SaturationPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function SaturationPanel({ params, onChange }: SaturationPanelProps) {
  const amount = (params?.amount as number) ?? 0;

  return (
    <PanelWrapper title="Saturation" active={!!params}>
      <RangeSlider
        label="Amount"
        value={amount}
        min={-100}
        max={100}
        defaultValue={0}
        onChange={(v) => onChange({ amount: v })}
        onReset={() => onChange(null)}
      />
    </PanelWrapper>
  );
}
