'use client';

import type { HistoryEntry } from '../../lib/history/HistoryManager';

interface HistoryPanelProps {
  entries: HistoryEntry[];
  currentIndex: number;
  onJumpTo: (index: number) => void;
}

export function HistoryPanel({ entries, currentIndex, onJumpTo }: HistoryPanelProps) {
  if (entries.length === 0) {
    return (
      <div className="p-3 text-[10px] text-arc-text-3">
        No history yet
      </div>
    );
  }

  return (
    <div className="max-h-[300px] overflow-y-auto">
      {entries.map((entry, i) => (
        <button
          key={entry.id}
          type="button"
          onClick={() => onJumpTo(i)}
          className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] transition-colors ${
            i === currentIndex
              ? 'bg-arc-gold-1/10 text-arc-gold-1'
              : i > currentIndex
              ? 'text-arc-text-3 opacity-50'
              : 'text-arc-text-2 hover:bg-arc-bg-3'
          }`}
        >
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${
            i === currentIndex ? 'bg-arc-gold-1' : 'bg-arc-border-2'
          }`} />
          <span className="truncate">{entry.label}</span>
        </button>
      ))}
    </div>
  );
}
