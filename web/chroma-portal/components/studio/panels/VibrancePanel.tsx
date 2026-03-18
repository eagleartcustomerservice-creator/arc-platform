'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface VibrancePanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function VibrancePanel({ params, onChange }: VibrancePanelProps) {
  const amount = (params?.amount as number) ?? 0;

  return (
    <PanelWrapper title="Vibrance" active={!!params}>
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
