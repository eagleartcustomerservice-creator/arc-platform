'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface DefinitionPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function DefinitionPanel({ params, onChange }: DefinitionPanelProps) {
  const amount = (params?.amount as number) ?? 0;

  return (
    <PanelWrapper title="Definition" active={!!params}>
      <RangeSlider
        label="Amount"
        value={amount}
        min={-100}
        max={100}
        defaultValue={0}
        onChange={(v) => onChange({ ...params, amount: v })}
        onReset={() => onChange(null)}
      />
    </PanelWrapper>
  );
}
