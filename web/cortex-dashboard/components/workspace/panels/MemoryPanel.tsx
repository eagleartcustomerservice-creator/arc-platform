'use client';

import { useState, useCallback } from 'react';
import { api } from '@arc/shared/lib/api-client';

interface MemoryPanelProps {
  contextEntityId?: string;
}

interface MemoryEntry {
  id: string;
  type: string;
  content: string;
  confidence: number;
  timestamp: string;
}

export function MemoryPanel({ contextEntityId }: MemoryPanelProps) {
  const [query, setQuery] = useState('');
  const [memories, setMemories] = useState<MemoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [storeInput, setStoreInput] = useState('');

  const searchMemory = useCallback(async () => {
    if (!query.trim()) return;
    setLoading(true);
    try {
      const result = await api.cortex.memoryRecall(query, undefined, 20);
      const data = result as Record<string, unknown>;
      const entries = (data?.memories ?? data?.results ?? []) as MemoryEntry[];
      setMemories(Array.isArray(entries) ? entries : []);
    } catch { /* ignore */ }
    setLoading(false);
  }, [query]);

  const storeMemory = useCallback(async () => {
    if (!storeInput.trim()) return;
    try {
      await api.cortex.memoryRemember(contextEntityId ?? 'workspace', 'note', storeInput);
      setStoreInput('');
      // Re-search to show new memory
      if (query) searchMemory();
    } catch { /* ignore */ }
  }, [storeInput, contextEntityId, query, searchMemory]);

  return (
    <div className="p-4 space-y-3 flex flex-col h-full">
      {/* Search */}
      <div className="flex gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') searchMemory(); }}
          placeholder="Search memory..."
          className="flex-1 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2 py-1.5 text-xs text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none"
        />
        <button
          onClick={searchMemory}
          disabled={loading}
          className="shrink-0 rounded-[var(--arc-radius-button)] border border-arc-gold-border bg-arc-gold-dim px-2 py-1 text-[10px] font-semibold text-arc-gold-1 disabled:opacity-40"
        >
          Recall
        </button>
      </div>

      {/* Results */}
      <div className="flex-1 overflow-y-auto space-y-2 min-h-0">
        {loading && (
          <div className="space-y-2">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-12 rounded bg-arc-bg-3 animate-pulse" />
            ))}
          </div>
        )}
        {!loading && memories.map((mem) => (
          <div key={mem.id} className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 p-2.5">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[9px] uppercase tracking-wider text-arc-text-3">{mem.type}</span>
              <span className="text-[9px] font-mono text-arc-text-3">
                {Math.round((mem.confidence ?? 0) * 100)}%
              </span>
            </div>
            <p className="text-[11px] text-arc-text-1">{mem.content}</p>
          </div>
        ))}
        {!loading && memories.length === 0 && query && (
          <p className="text-xs text-arc-text-3 text-center py-4">No memories found</p>
        )}
      </div>

      {/* Store */}
      <div className="border-t border-arc-border-1 pt-3">
        <div className="flex gap-2">
          <input
            type="text"
            value={storeInput}
            onChange={(e) => setStoreInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') storeMemory(); }}
            placeholder="Store a memory..."
            className="flex-1 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2 py-1.5 text-xs text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none"
          />
          <button
            onClick={storeMemory}
            disabled={!storeInput.trim()}
            className="shrink-0 rounded-[var(--arc-radius-button)] border border-arc-gold-border bg-arc-gold-dim px-2 py-1 text-[10px] font-semibold text-arc-gold-1 disabled:opacity-40"
          >
            Store
          </button>
        </div>
      </div>
    </div>
  );
}
