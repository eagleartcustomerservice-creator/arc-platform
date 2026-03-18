'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface DehazePanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function DehazePanel({ params, onChange }: DehazePanelProps) {
  const amount = (params?.amount as number) ?? 0;
  const airlight = (params?.airlight as number) ?? 80;

  const update = (key: string, value: number) => {
    onChange({ amount, airlight, ...params, [key]: value });
  };

  return (
    <PanelWrapper title="Dehaze" active={!!params}>
      <RangeSlider
        label="Amount"
        value={amount}
        min={-100}
        max={100}
        defaultValue={0}
        onChange={(v) => update('amount', v)}
        onReset={() => onChange(null)}
      />
      <RangeSlider
        label="Airlight"
        value={airlight}
        min={10}
        max={100}
        defaultValue={80}
        onChange={(v) => update('airlight', v)}
        onReset={() => onChange(null)}
      />
    </PanelWrapper>
  );
}
