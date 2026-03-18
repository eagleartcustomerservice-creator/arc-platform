'use client';

import { GlowDot } from './shared/GlowDot';

interface FieldHeaderProps {
  sseConnected: boolean;
  activeTaskCount: number;
  activeAgentCount: number;
}

export function FieldHeader({ sseConnected, activeTaskCount, activeAgentCount }: FieldHeaderProps) {
  return (
    <div className="flex items-center justify-between px-5 py-2.5 border-b border-arc-border-1 bg-arc-bg-1/60 backdrop-blur-xl shrink-0">
      <div className="flex items-center gap-3">
        <h1 className="text-sm font-semibold tracking-wide text-arc-text-1 font-display">Cognitive Field</h1>
        <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
        <div className="flex items-center gap-1.5">
          <GlowDot status={sseConnected ? 'connected' : 'error'} size={6} />
          <span className="text-[11px] text-arc-text-3">
            {sseConnected ? 'Live' : 'Offline'}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-arc-text-3">Agents</span>
          <span className="text-xs font-mono font-semibold tabular-nums text-arc-gold-1">{activeAgentCount}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-arc-text-3">Tasks</span>
          <span className="text-xs font-mono font-semibold tabular-nums text-arc-gold-1">{activeTaskCount}</span>
        </div>
      </div>
    </div>
  );
}
