'use client';

import { useState, useCallback } from 'react';
import { GlowDot } from '@/components/field/shared/GlowDot';

interface WorkspaceHeaderProps {
  sseConnected: boolean;
  loading: boolean;
  onSearch: (entityId: string) => void;
}

export function WorkspaceHeader({ sseConnected, loading, onSearch }: WorkspaceHeaderProps) {
  const [searchInput, setSearchInput] = useState('');

  const handleSubmit = useCallback(() => {
    const id = searchInput.trim();
    if (id) onSearch(id);
  }, [searchInput, onSearch]);

  return (
    <div className="flex items-center justify-between px-5 py-2.5 border-b border-arc-border-1 bg-arc-bg-1/60 backdrop-blur-xl shrink-0">
      <div className="flex items-center gap-3">
        <h1 className="text-sm font-semibold tracking-wide text-arc-text-1 font-display">Cognitive Workspace</h1>
        <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
        <div className="flex items-center gap-1.5">
          <GlowDot status={sseConnected ? 'connected' : 'error'} size={6} />
          <span className="text-[11px] text-arc-text-3">{sseConnected ? 'Live' : 'Offline'}</span>
        </div>
        {loading && (
          <div className="w-3 h-3 rounded-full border border-arc-gold-1 border-t-transparent animate-spin" />
        )}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }}
          placeholder="Search entity ID..."
          className="w-64 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-3 py-1.5 text-xs text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none font-mono"
        />
        <button
          onClick={handleSubmit}
          disabled={!searchInput.trim()}
          className="shrink-0 rounded-[var(--arc-radius-button)] border border-arc-gold-border bg-arc-gold-dim px-3 py-1.5 text-[10px] font-semibold text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-bg-1 transition-colors disabled:opacity-40"
        >
          Load Graph
        </button>
      </div>
    </div>
  );
}
