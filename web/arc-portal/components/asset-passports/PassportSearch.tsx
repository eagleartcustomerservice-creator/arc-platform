/**
 * Passport Search Component
 *
 * Search input for asset ID to load passport.
 */

'use client';

import { useState } from 'react';

interface PassportSearchProps {
  onSelect: (assetId: string) => void;
}

export function PassportSearch({ onSelect }: PassportSearchProps) {
  const [input, setInput] = useState('');
  const [recent, setRecent] = useState<string[]>([]);

  const handleSearch = () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    onSelect(trimmed);
    setRecent((prev) => [trimmed, ...prev.filter((id) => id !== trimmed)].slice(0, 5));
  };

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-6">
      <h3 className="text-lg font-semibold text-arc-text-1 mb-3">Load Asset Passport</h3>
      <div className="flex gap-3">
        <input
          type="text"
          placeholder="Enter asset ID (master_id)..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          className="flex-1 px-4 py-2 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none font-mono duration-[var(--arc-transition-fast)]"
        />
        <button
          onClick={handleSearch}
          disabled={!input.trim()}
          className="px-6 py-2 bg-arc-gold-1 text-arc-black font-semibold rounded-[var(--arc-radius-button)] text-sm duration-[var(--arc-transition-fast)] disabled:opacity-50"
        >
          Load Passport
        </button>
      </div>

      {recent.length > 0 && (
        <div className="mt-3">
          <div className="text-xs text-arc-text-3 mb-1">Recent lookups:</div>
          <div className="flex flex-wrap gap-2">
            {recent.map((id) => (
              <button
                key={id}
                onClick={() => { setInput(id); onSelect(id); }}
                className="px-2 py-1 bg-arc-bg-3 hover:bg-arc-gold-dim text-xs font-mono text-arc-text-2 rounded-[var(--arc-radius-pill)] duration-[var(--arc-transition-fast)]"
              >
                {id.length > 24 ? `${id.slice(0, 12)}...${id.slice(-8)}` : id}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
