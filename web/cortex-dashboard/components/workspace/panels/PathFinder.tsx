'use client';

import { useState, useCallback } from 'react';

interface PathFinderProps {
  onFindPath: (fromId: string, toId: string) => void;
  onClear: () => void;
  selectedEntityId?: string;
}

export function PathFinder({ onFindPath, onClear, selectedEntityId }: PathFinderProps) {
  const [fromId, setFromId] = useState(selectedEntityId ?? '');
  const [toId, setToId] = useState('');
  const [searching, setSearching] = useState(false);

  // Update fromId when selection changes
  useState(() => {
    if (selectedEntityId) setFromId(selectedEntityId);
  });

  const handleSearch = useCallback(async () => {
    if (!fromId.trim() || !toId.trim()) return;
    setSearching(true);
    onFindPath(fromId.trim(), toId.trim());
    setSearching(false);
  }, [fromId, toId, onFindPath]);

  return (
    <div className="p-4 space-y-3">
      <div>
        <label className="text-[10px] text-arc-text-3 uppercase tracking-wider mb-1 block">From</label>
        <input
          type="text"
          value={fromId}
          onChange={(e) => setFromId(e.target.value)}
          placeholder="Source entity ID"
          className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2 py-1.5 text-xs text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none font-mono"
        />
      </div>
      <div>
        <label className="text-[10px] text-arc-text-3 uppercase tracking-wider mb-1 block">To</label>
        <input
          type="text"
          value={toId}
          onChange={(e) => setToId(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
          placeholder="Target entity ID"
          className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2 py-1.5 text-xs text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none font-mono"
        />
      </div>
      <div className="flex gap-2">
        <button
          onClick={handleSearch}
          disabled={searching || !fromId.trim() || !toId.trim()}
          className="flex-1 rounded-[var(--arc-radius-button)] border border-arc-gold-border bg-arc-gold-dim px-3 py-2 text-[10px] font-semibold text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-bg-1 transition-colors disabled:opacity-40"
        >
          {searching ? 'Searching...' : 'Find Path'}
        </button>
        <button
          onClick={onClear}
          className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-3 py-2 text-[10px] font-semibold text-arc-text-3 hover:text-arc-text-1 transition-colors"
        >
          Clear
        </button>
      </div>
    </div>
  );
}
