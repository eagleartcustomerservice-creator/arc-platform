'use client';

import { useState, useCallback, useRef } from 'react';
import type { SearchResult, SearchResponse } from '../lib/searchTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseCommandBarResult {
  query: string;
  setQuery: (q: string) => void;
  results: SearchResult[];
  isSearching: boolean;
  selectedIndex: number;
  setSelectedIndex: (i: number) => void;
  moveSelection: (dir: 1 | -1) => void;
}

export function useCommandBar(): UseCommandBarResult {
  const [query, setQueryState] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setQuery = useCallback((q: string) => {
    setQueryState(q);
    setSelectedIndex(0);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    if (q.trim().length < 2) { setResults([]); setIsSearching(false); return; }
    setIsSearching(true);
    debounceRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const token = localStorage.getItem('arc_access_token');
        const res = await fetch(`${API_BASE}/v1/hub/search?q=${encodeURIComponent(q.trim())}&limit=20`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        });
        const json: SearchResponse = await res.json();
        if (json.ok) setResults(json.data);
      } catch (err: unknown) {
        if ((err as Error).name !== 'AbortError') setResults([]);
      } finally { setIsSearching(false); }
    }, 250);
  }, []);

  const moveSelection = useCallback((dir: 1 | -1) => {
    setSelectedIndex((prev) => {
      const next = prev + dir;
      if (next < 0) return results.length - 1;
      if (next >= results.length) return 0;
      return next;
    });
  }, [results.length]);

  return { query, setQuery, results, isSearching, selectedIndex, setSelectedIndex, moveSelection };
}
