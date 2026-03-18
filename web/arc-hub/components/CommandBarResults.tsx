'use client';

import type { SearchResult } from '../lib/searchTypes';

interface Props {
  results: SearchResult[];
  selectedIndex: number;
  onSelect: (result: SearchResult) => void;
  onHover: (index: number) => void;
}

export function CommandBarResults({ results, selectedIndex, onSelect, onHover }: Props) {
  if (results.length === 0) return null;
  return (
    <div className="max-h-80 overflow-y-auto">
      {results.map((result, i) => (
        <button key={`${result.type}-${result.id}`} type="button"
          className={['w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors', i === selectedIndex ? 'bg-arc-gold-dim' : 'hover:bg-arc-bg-3'].join(' ')}
          onClick={() => onSelect(result)} onMouseEnter={() => onHover(i)}>
          <span className="text-base shrink-0">{result.type === 'person' ? '\u{1F464}' : '\u{1F3A8}'}</span>
          <div className="min-w-0 flex-1">
            <p className={`text-sm font-medium truncate ${i === selectedIndex ? 'text-arc-gold-1' : 'text-arc-text-1'}`}>{result.title}</p>
            <p className="text-xs text-arc-text-3 truncate">{result.subtitle}</p>
          </div>
          <span className="text-[10px] text-arc-text-3 uppercase shrink-0">{result.type}</span>
        </button>
      ))}
    </div>
  );
}
