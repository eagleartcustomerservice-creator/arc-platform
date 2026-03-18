'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useCommandBar } from '../hooks/useCommandBar';
import { CommandBarResults } from './CommandBarResults';
import type { SearchResult } from '../lib/searchTypes';

interface CommandBarProps { onClose: () => void; }

export function CommandBar({ onClose }: CommandBarProps) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const { query, setQuery, results, isSearching, selectedIndex, setSelectedIndex, moveSelection } = useCommandBar();

  useEffect(() => { inputRef.current?.focus(); }, []);

  function handleSelect(result: SearchResult) {
    onClose();
    if (result.type === 'person') router.push(`/profile/${result.id}`);
    else if (result.type === 'asset') router.push(`/asset/${result.id}`);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); moveSelection(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); moveSelection(-1); }
    else if (e.key === 'Enter' && results[selectedIndex]) { e.preventDefault(); handleSelect(results[selectedIndex]); }
    else if (e.key === 'Escape') { onClose(); }
  }

  return (
    <>
      <div className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="fixed top-[20%] left-1/2 -translate-x-1/2 z-[61] w-full max-w-xl">
        <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-1 shadow-[var(--arc-shadow-panel)] overflow-hidden">
          <div className="flex items-center gap-3 px-4 py-3 border-b border-arc-border-1">
            <svg className="w-5 h-5 text-arc-text-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input ref={inputRef} type="text" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={handleKeyDown}
              placeholder="Search people, assets, portals..." className="flex-1 bg-transparent text-sm text-arc-text-1 placeholder:text-arc-text-3 outline-none" />
            {isSearching && <div className="w-4 h-4 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin shrink-0" />}
            <kbd className="text-[10px] font-mono text-arc-text-3 bg-arc-bg-3 px-1.5 py-0.5 rounded border border-arc-border-1">esc</kbd>
          </div>
          <CommandBarResults results={results} selectedIndex={selectedIndex} onSelect={handleSelect} onHover={setSelectedIndex} />
          {query.length >= 2 && !isSearching && results.length === 0 && (
            <div className="px-4 py-8 text-center"><p className="text-sm text-arc-text-3">No results for &ldquo;{query}&rdquo;</p></div>
          )}
          {query.length < 2 && (
            <div className="px-4 py-6 text-center"><p className="text-xs text-arc-text-3">Type at least 2 characters to search across the platform.</p></div>
          )}
          <div className="flex items-center gap-4 px-4 py-2 border-t border-arc-border-1 bg-arc-bg-2/50">
            <span className="text-[10px] text-arc-text-3">&uarr;&darr; navigate</span>
            <span className="text-[10px] text-arc-text-3">&crarr; select</span>
            <span className="text-[10px] text-arc-text-3">esc close</span>
          </div>
        </div>
      </div>
    </>
  );
}
