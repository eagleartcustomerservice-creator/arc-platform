'use client';

import { useState, useEffect, useCallback } from 'react';

const STORAGE_KEY = 'arc-exchange-watchlist';

function readWatchlist(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function useWatchlist() {
  const [watchlist, setWatchlist] = useState<string[]>(readWatchlist);

  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === STORAGE_KEY) {
        setWatchlist(readWatchlist());
      }
    }
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const save = useCallback((ids: string[]) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
    setWatchlist(ids);
  }, []);

  const add = useCallback((listingId: string) => {
    const next = [...new Set([...readWatchlist(), listingId])];
    save(next);
  }, [save]);

  const remove = useCallback((listingId: string) => {
    save(readWatchlist().filter((id) => id !== listingId));
  }, [save]);

  const toggle = useCallback((listingId: string) => {
    const current = readWatchlist();
    if (current.includes(listingId)) {
      save(current.filter((id) => id !== listingId));
    } else {
      save([...current, listingId]);
    }
  }, [save]);

  const has = useCallback((listingId: string) => watchlist.includes(listingId), [watchlist]);

  return { watchlist, add, remove, toggle, has };
}
