'use client';

import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface ColorChannelsPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

export function ColorChannelsPanel({ params, onChange }: ColorChannelsPanelProps) {
  const red = (params?.red as number) ?? 100;
  const green = (params?.green as number) ?? 100;
  const blue = (params?.blue as number) ?? 100;
  const preserveLum = (params?.preserveLum as boolean) ?? false;

  const update = (key: string, value: unknown) => {
    onChange({ red, green, blue, preserveLum, ...params, [key]: value });
  };

  return (
    <PanelWrapper title="Color Channels" active={!!params}>
      <RangeSlider
        label="Red"
        value={red}
        min={0}
        max={200}
        defaultValue={100}
        onChange={(v) => update('red', v)}
        onReset={() => onChange(null)}
      />
      <RangeSlider
        label="Green"
        value={green}
        min={0}
        max={200}
        defaultValue={100}
        onChange={(v) => update('green', v)}
        onReset={() => onChange(null)}
      />
      <RangeSlider
        label="Blue"
        value={blue}
        min={0}
        max={200}
        defaultValue={100}
        onChange={(v) => update('blue', v)}
        onReset={() => onChange(null)}
      />
      <label className="flex items-center gap-2 text-[10px] text-arc-text-2 mt-1">
        <input
          type="checkbox"
          checked={preserveLum}
          onChange={(e) => update('preserveLum', e.target.checked)}
          className="accent-[var(--arc-gold-1)]"
        />
        Preserve Luminance
      </label>
    </PanelWrapper>
  );
}
