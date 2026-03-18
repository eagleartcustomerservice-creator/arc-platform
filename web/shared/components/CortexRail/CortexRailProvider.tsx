'use client';

import { createContext, useCallback, useEffect, useState, type ReactNode } from 'react';
import { type CortexScope, getCortexScope } from './scopes';

export type CortexRailMode = 'hidden' | 'collapsed' | 'expanded';

export interface CortexRailContextValue {
  mode: CortexRailMode;
  setMode: (mode: CortexRailMode) => void;
  toggle: () => void;
  unreadCount: number;
  setUnreadCount: (n: number | ((prev: number) => number)) => void;
  /** Portal scope — undefined means unrestricted (full Cortex) */
  scope: CortexScope | undefined;
  /** Raw scope ID string for API calls */
  scopeId: string | undefined;
}

export const CortexRailContext = createContext<CortexRailContextValue | null>(null);

const STORAGE_KEY = 'arc:cortex-rail-mode';

export interface CortexRailProviderProps {
  children: ReactNode;
  /** Scope ID to restrict Cortex to a portal domain. Omit for full Cortex. */
  scope?: string;
}

export function CortexRailProvider({ children, scope: scopeId }: CortexRailProviderProps) {
  const scope = scopeId ? getCortexScope(scopeId) : undefined;
  const [mode, setModeState] = useState<CortexRailMode>('collapsed');
  const [unreadCount, setUnreadCount] = useState(0);

  // Hydrate from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY) as CortexRailMode | null;
      if (stored && ['hidden', 'collapsed', 'expanded'].includes(stored)) {
        setModeState(stored);
      }
    } catch { /* SSR / private mode */ }
  }, []);

  const setMode = useCallback((next: CortexRailMode) => {
    setModeState(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* noop */ }
  }, []);

  // Toggle cycle: collapsed ↔ expanded (hidden stays hidden until explicitly set)
  const toggle = useCallback(() => {
    setModeState((prev) => {
      const next = prev === 'expanded' ? 'collapsed' : 'expanded';
      try { localStorage.setItem(STORAGE_KEY, next); } catch { /* noop */ }
      return next;
    });
  }, []);

  // Keyboard shortcut: Cmd+Shift+K / Ctrl+Shift+K
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'K') {
        e.preventDefault();
        toggle();
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [toggle]);

  // Set data attribute on <html> for CSS-driven content offset
  useEffect(() => {
    document.documentElement.setAttribute('data-cortex-mode', mode);
    return () => document.documentElement.removeAttribute('data-cortex-mode');
  }, [mode]);

  return (
    <CortexRailContext.Provider value={{ mode, setMode, toggle, unreadCount, setUnreadCount, scope, scopeId }}>
      {children}
    </CortexRailContext.Provider>
  );
}
