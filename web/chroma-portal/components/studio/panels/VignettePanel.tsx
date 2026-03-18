'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface VignettePanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function VignettePanel({ params, onChange }: VignettePanelProps) {
  const amount = (params?.amount as number) ?? 0;
  const midpoint = (params?.midpoint as number) ?? 50;
  const roundness = (params?.roundness as number) ?? 50;
  const feather = (params?.feather as number) ?? 50;

  const update = (key: string, value: number) => {
    onChange({ ...params, [key]: value });
  };

  return (
    <PanelWrapper title="Vignette" active={!!params}>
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
        label="Midpoint"
        value={midpoint}
        min={0}
        max={100}
        defaultValue={50}
        onChange={(v) => update('midpoint', v)}
      />
      <RangeSlider
        label="Roundness"
        value={roundness}
        min={0}
        max={100}
        defaultValue={50}
        onChange={(v) => update('roundness', v)}
      />
      <RangeSlider
        label="Feather"
        value={feather}
        min={0}
        max={100}
        defaultValue={50}
        onChange={(v) => update('feather', v)}
      />
    </PanelWrapper>
  );
}
