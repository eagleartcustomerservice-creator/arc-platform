'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface PolarizationPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function PolarizationPanel({ params, onChange }: PolarizationPanelProps) {
  const angle = (params?.angle as number) ?? 0;
  const strength = (params?.strength as number) ?? 0;
  const threshold = (params?.threshold as number) ?? 70;
  const dehaze = (params?.dehaze as number) ?? 0;

  const update = (key: string, value: number) => {
    onChange({ angle, strength, threshold, dehaze, ...params, [key]: value });
  };

  return (
    <PanelWrapper title="Polarization / Glare" active={!!params}>
      <RangeSlider
        label="Angle"
        value={angle}
        min={0}
        max={180}
        defaultValue={0}
        onChange={(v) => update('angle', v)}
        onReset={() => onChange(null)}
      />
      <RangeSlider
        label="Strength"
        value={strength}
        min={0}
        max={100}
        defaultValue={0}
        onChange={(v) => update('strength', v)}
        onReset={() => onChange(null)}
      />
      <RangeSlider
        label="Threshold"
        value={threshold}
        min={0}
        max={100}
        defaultValue={70}
        onChange={(v) => update('threshold', v)}
        onReset={() => onChange(null)}
      />
      <RangeSlider
        label="Dehaze"
        value={dehaze}
        min={0}
        max={100}
        defaultValue={0}
        onChange={(v) => update('dehaze', v)}
        onReset={() => onChange(null)}
      />
    </PanelWrapper>
  );
}
