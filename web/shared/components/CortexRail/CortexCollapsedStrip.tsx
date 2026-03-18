'use client';

import { useCortexRail } from './useCortexRail';
import { CortexAvatar } from './CortexAvatar';

export function CortexCollapsedStrip() {
  const { setMode, unreadCount } = useCortexRail();

  return (
    <div
      className="fixed top-0 right-0 bottom-0 z-30 hidden lg:flex flex-col items-center gap-4 pt-4 border-l border-arc-border-1 bg-arc-bg-1/90 backdrop-blur-lg"
      style={{ width: 'var(--arc-rail-collapsed-width)' }}
    >
      {/* Avatar button — click to expand */}
      <button
        onClick={() => setMode('expanded')}
        className="relative group p-1 rounded-full transition-all duration-[var(--arc-transition-base)] hover:shadow-[var(--arc-shadow-gold-glow)]"
        aria-label="Open Cortex panel"
        title="Cortex (⌘⇧K)"
      >
        <CortexAvatar size={32} />

        {/* Pulse dot — active connection indicator */}
        <span className="absolute top-0 right-0 w-2 h-2 rounded-full bg-arc-success ring-2 ring-arc-bg-1 animate-pulse" />

        {/* Unread badge */}
        {unreadCount > 0 && (
          <span className="absolute -bottom-1 -right-1 min-w-[18px] h-[18px] flex items-center justify-center rounded-full bg-arc-gold-1 text-arc-black text-[10px] font-bold ring-2 ring-arc-bg-1">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Vertical "CORTEX" label */}
      <span
        className="text-[10px] font-semibold tracking-[0.15em] text-arc-text-3 uppercase select-none"
        style={{ writingMode: 'vertical-rl', textOrientation: 'mixed' }}
      >
        Cortex
      </span>
    </div>
  );
}
