'use client';

import { useState } from 'react';
import { RangeSlider } from '@arc/shared/components/RangeSlider';
import { PanelWrapper } from './PanelWrapper';

interface HslPanelProps {
  params?: Record<string, unknown>;
  onChange: (params: Record<string, unknown> | null) => void;
}

const CHANNELS = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'] as const;

type ChannelName = typeof CHANNELS[number];

interface ChannelHsl {
  hue: number;
  saturation: number;
  lightness: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function toNumber(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeChannels(
  params: Record<string, unknown> | undefined,
): Partial<Record<ChannelName, ChannelHsl>> {
  if (!params) return {};
  const out: Partial<Record<ChannelName, ChannelHsl>> = {};

  // Backward compatibility: older stored graphs used split maps (hue/sat/lum).
  const hueMap = asRecord(params.hue);
  const satMap = asRecord(params.sat ?? params.saturation);
  const lumMap = asRecord(params.lum ?? params.lightness ?? params.luminosity);

  for (const channel of CHANNELS) {
    const direct = asRecord(params[channel]);
    const hue = toNumber(direct?.hue ?? hueMap?.[channel], 0);
    const saturation = toNumber(direct?.saturation ?? satMap?.[channel], 0);
    const lightness = toNumber(direct?.lightness ?? lumMap?.[channel], 0);
    if (hue !== 0 || saturation !== 0 || lightness !== 0) {
      out[channel] = { hue, saturation, lightness };
    }
  }
  return out;
}

export function HslPanel({ params, onChange }: HslPanelProps) {
  const [activeChannel, setActiveChannel] = useState<ChannelName>('red');
  const normalized = normalizeChannels(params);
  const ch = normalized[activeChannel] ?? { hue: 0, saturation: 0, lightness: 0 };

  const update = (key: keyof ChannelHsl, value: number) => {
    const current = normalized[activeChannel] ?? { hue: 0, saturation: 0, lightness: 0 };
    const updated = { ...current, [key]: value };
    // If all zero, remove the channel key
    const allZero = updated.hue === 0 && updated.saturation === 0 && updated.lightness === 0;
    const next: Partial<Record<ChannelName, ChannelHsl>> = { ...normalized };
    if (allZero) {
      delete next[activeChannel];
    } else {
      next[activeChannel] = updated;
    }
    // If no channels left, clear the op
    const hasAnyChannel = CHANNELS.some((c) => next[c]);
    onChange(hasAnyChannel ? next : null);
  };

  return (
    <PanelWrapper title="HSL" active={!!params}>
      {/* Channel tabs */}
      <div className="flex flex-wrap gap-1 mb-3">
        {CHANNELS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setActiveChannel(c)}
            className={`px-2 py-0.5 text-[10px] rounded-[var(--arc-radius-pill)] font-medium capitalize transition-colors ${
              activeChannel === c
                ? 'bg-arc-gold-1 text-arc-black'
                : 'bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-1'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <RangeSlider label="Hue" value={ch.hue} min={-180} max={180} defaultValue={0} onChange={(v) => update('hue', v)} />
      <RangeSlider label="Saturation" value={ch.saturation} min={-100} max={100} defaultValue={0} onChange={(v) => update('saturation', v)} />
      <RangeSlider label="Lightness" value={ch.lightness} min={-100} max={100} defaultValue={0} onChange={(v) => update('lightness', v)} />
    </PanelWrapper>
  );
}
