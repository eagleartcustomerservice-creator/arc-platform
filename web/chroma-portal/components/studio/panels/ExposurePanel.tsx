'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface ExposurePanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function ExposurePanel({ params, onChange }: ExposurePanelProps) {
  const ev = (params?.ev as number) ?? 0;
  const gamma = (params?.gamma as number) ?? 1;
  const whites = (params?.whites as number) ?? 0;
  const blacks = (params?.blacks as number) ?? 0;
  const highlights = (params?.highlights as number) ?? 0;
  const midtones = (params?.midtones as number) ?? 0;
  const shadows = (params?.shadows as number) ?? 0;

  const emit = (next: Record<string, unknown>) => {
    const merged = { ev, gamma, whites, blacks, highlights, midtones, shadows, ...params, ...next };
    const isDefault =
      Number(merged.ev ?? 0) === 0 &&
      Number(merged.gamma ?? 1) === 1 &&
      Number(merged.whites ?? 0) === 0 &&
      Number(merged.blacks ?? 0) === 0 &&
      Number(merged.highlights ?? 0) === 0 &&
      Number(merged.midtones ?? 0) === 0 &&
      Number(merged.shadows ?? 0) === 0;
    onChange(isDefault ? null : merged);
  };

  return (
    <PanelWrapper title="Exposure" active={!!params}>
      <RangeSlider
        label="EV"
        value={ev}
        min={-4}
        max={4}
        step={0.1}
        unit=" EV"
        defaultValue={0}
        onChange={(v) => emit({ ev: v })}
        onReset={() => emit({ ev: 0 })}
      />
      <RangeSlider
        label="Gamma"
        value={gamma}
        min={0.1}
        max={3}
        step={0.01}
        defaultValue={1}
        onChange={(v) => emit({ gamma: v })}
        onReset={() => emit({ gamma: 1 })}
      />

      <div className="h-px bg-arc-border-1 my-1" />

      <RangeSlider
        label="Whites"
        value={whites}
        min={-100}
        max={100}
        step={1}
        defaultValue={0}
        onChange={(v) => emit({ whites: v })}
        onReset={() => emit({ whites: 0 })}
      />
      <RangeSlider
        label="Blacks"
        value={blacks}
        min={-100}
        max={100}
        step={1}
        defaultValue={0}
        onChange={(v) => emit({ blacks: v })}
        onReset={() => emit({ blacks: 0 })}
      />
      <RangeSlider
        label="Highlights"
        value={highlights}
        min={-100}
        max={100}
        step={1}
        defaultValue={0}
        onChange={(v) => emit({ highlights: v })}
        onReset={() => emit({ highlights: 0 })}
      />
      <RangeSlider
        label="Midtones"
        value={midtones}
        min={-100}
        max={100}
        step={1}
        defaultValue={0}
        onChange={(v) => emit({ midtones: v })}
        onReset={() => emit({ midtones: 0 })}
      />
      <RangeSlider
        label="Shadows"
        value={shadows}
        min={-100}
        max={100}
        step={1}
        defaultValue={0}
        onChange={(v) => emit({ shadows: v })}
        onReset={() => emit({ shadows: 0 })}
      />
    </PanelWrapper>
  );
}
