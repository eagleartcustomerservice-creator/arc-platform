'use client';

import { GlowDot } from '@/components/field/shared/GlowDot';

interface WorldHeaderProps {
  sseConnected: boolean;
  timeWindow: string;
  onTimeWindowChange: (window: string) => void;
}

const TIME_WINDOWS = ['7d', '30d', '90d', '1y'];

export function WorldHeader({ sseConnected, timeWindow, onTimeWindowChange }: WorldHeaderProps) {
  return (
    <div className="flex items-center justify-between px-5 py-2.5 border-b border-arc-border-1 bg-arc-bg-1/60 backdrop-blur-xl shrink-0">
      <div className="flex items-center gap-3">
        <h1 className="text-sm font-semibold tracking-wide text-arc-text-1 font-display">World Model</h1>
        <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
        <div className="flex items-center gap-1.5">
          <GlowDot status={sseConnected ? 'connected' : 'error'} size={6} />
          <span className="text-[11px] text-arc-text-3">{sseConnected ? 'Live' : 'Offline'}</span>
        </div>
      </div>
      <div className="flex items-center gap-1">
        {TIME_WINDOWS.map((w) => (
          <button
            key={w}
            onClick={() => onTimeWindowChange(w)}
            className={[
              'rounded-[var(--arc-radius-button)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider transition-colors',
              timeWindow === w
                ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                : 'text-arc-text-3 hover:text-arc-text-2 border border-transparent',
            ].join(' ')}
          >
            {w}
          </button>
        ))}
      </div>
    </div>
  );
}
