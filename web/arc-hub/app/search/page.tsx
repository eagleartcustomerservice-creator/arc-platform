'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { SearchResult, SearchResponse } from '../../lib/searchTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

export default function SearchPage() {
  const params = useSearchParams();
  const q = params.get('q') ?? '';
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (q.length < 2) return;
    setIsLoading(true);
    const token = localStorage.getItem('arc_access_token');
    fetch(`${API_BASE}/v1/hub/search?q=${encodeURIComponent(q)}&limit=50`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((r) => r.json())
      .then((j: SearchResponse) => { if (j.ok) setResults(j.data); })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, [q]);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-arc-text-1">Search: &ldquo;{q}&rdquo;</h1>
      {isLoading && <p className="text-sm text-arc-text-3">Searching...</p>}
      {!isLoading && results.length === 0 && q.length >= 2 && <p className="text-sm text-arc-text-3">No results found.</p>}
      <div className="space-y-2">
        {results.map((r) => (
          <div key={`${r.type}-${r.id}`} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 px-4 py-3">
            <p className="text-sm font-medium text-arc-text-1">{r.title}</p>
            <p className="text-xs text-arc-text-3">{r.subtitle} — {r.type}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
