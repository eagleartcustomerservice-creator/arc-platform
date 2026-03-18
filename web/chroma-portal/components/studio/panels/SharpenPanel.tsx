'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface SharpenPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function SharpenPanel({ params, onChange }: SharpenPanelProps) {
  const amount = (params?.amount as number) ?? 0;
  const radius = (params?.radius as number) ?? 1.0;

  return (
    <PanelWrapper title="Sharpen" active={!!params}>
      <RangeSlider
        label="Amount"
        value={amount}
        min={0}
        max={200}
        defaultValue={0}
        onChange={(v) => onChange({ amount: v, radius })}
        onReset={() => onChange(null)}
      />
      <RangeSlider
        label="Radius"
        value={radius}
        min={0.1}
        max={5.0}
        step={0.1}
        unit="px"
        defaultValue={1.0}
        onChange={(v) => onChange({ amount, radius: v })}
      />
    </PanelWrapper>
  );
}
