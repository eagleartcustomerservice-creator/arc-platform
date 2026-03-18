'use client';

import { useState, useCallback, useEffect } from 'react';

export interface FieldLayout {
  /** Constellation panel height ratio (0-1) */
  constellationRatio: number;
  /** Economic strip height in px */
  stripHeight: number;
}

const STORAGE_KEY = 'cortex-field-layout';

const DEFAULT_LAYOUT: FieldLayout = {
  constellationRatio: 0.55,
  stripHeight: 80,
};

export function useFieldLayout() {
  const [layout, setLayout] = useState<FieldLayout>(DEFAULT_LAYOUT);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) setLayout(JSON.parse(stored));
    } catch { /* ignore */ }
  }, []);

  const updateLayout = useCallback((patch: Partial<FieldLayout>) => {
    setLayout((prev) => {
      const next = { ...prev, ...patch };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const resetLayout = useCallback(() => {
    setLayout(DEFAULT_LAYOUT);
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  }, []);

  return { layout, updateLayout, resetLayout };
}
