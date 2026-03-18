'use client';

import { createContext, useContext, useReducer, useCallback, type ReactNode } from 'react';
import { clearSession } from '../../lib/persistence/studioSessionStorage';
import { deleteImage } from '../../lib/persistence/studioIndexedDb';

/* ── Tab model ────────────────────────────────────────────── */

export interface StudioTab {
  sessionId: string;
  label: string;
  kind: 'master' | 'derivative' | 'local';
  parentSessionId?: string;
}

interface StudioModeState {
  tabs: StudioTab[];
  activeTabId: string | null;
  isFocused: boolean;
}

/* ── Actions ──────────────────────────────────────────────── */

type Action =
  | { type: 'OPEN_STUDIO'; tab: StudioTab }
  | { type: 'ADD_TAB'; tab: StudioTab }
  | { type: 'SWITCH_TAB'; sessionId: string }
  | { type: 'CLOSE_TAB'; sessionId: string }
  | { type: 'CLOSE_STUDIO' }
  | { type: 'FOCUS' }
  | { type: 'MINIMIZE' };

function reducer(state: StudioModeState, action: Action): StudioModeState {
  switch (action.type) {
    case 'OPEN_STUDIO': {
      // Replace all tabs with a single new tab (backwards-compatible open)
      return {
        tabs: [action.tab],
        activeTabId: action.tab.sessionId,
        isFocused: true,
      };
    }
    case 'ADD_TAB': {
      return {
        ...state,
        tabs: [...state.tabs, action.tab],
        activeTabId: action.tab.sessionId,
      };
    }
    case 'SWITCH_TAB': {
      if (!state.tabs.some((t) => t.sessionId === action.sessionId)) return state;
      return { ...state, activeTabId: action.sessionId };
    }
    case 'CLOSE_TAB': {
      const remaining = state.tabs.filter((t) => t.sessionId !== action.sessionId);
      if (remaining.length === 0) {
        // Keep studio open with empty state — ready for a new file
        return { tabs: [], activeTabId: null, isFocused: true };
      }
      const needsSwitch = state.activeTabId === action.sessionId;
      return {
        ...state,
        tabs: remaining,
        activeTabId: needsSwitch ? remaining[remaining.length - 1].sessionId : state.activeTabId,
      };
    }
    case 'CLOSE_STUDIO':
      return { tabs: [], activeTabId: null, isFocused: false };
    case 'FOCUS':
      return { ...state, isFocused: true };
    case 'MINIMIZE':
      return { ...state, isFocused: false };
    default:
      return state;
  }
}

/* ── Context shape ────────────────────────────────────────── */

interface StudioModeCtx {
  /** Backwards-compatible: sessionId of active tab (or null) */
  sessionId: string | null;
  isFocused: boolean;
  tabs: StudioTab[];
  activeTabId: string | null;
  activeTab: StudioTab | undefined;
  openStudio: (sessionId: string) => void;
  focusStudio: () => void;
  minimizeStudio: () => void;
  closeStudio: () => void;
  addTab: (tab: StudioTab) => void;
  switchTab: (sessionId: string) => void;
  closeTab: (sessionId: string) => void;
}

const StudioModeContext = createContext<StudioModeCtx | null>(null);

const INITIAL: StudioModeState = { tabs: [], activeTabId: null, isFocused: false };

export function StudioModeProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, INITIAL);

  const openStudio = useCallback((id: string) => {
    // Wipe any stale IndexedDB image so demo sessions always start fresh
    clearSession(id);
    deleteImage(id === 'demo' ? 'demo' : id).catch(() => {});
    dispatch({ type: 'OPEN_STUDIO', tab: { sessionId: id, label: 'Master', kind: 'master' } });
  }, []);

  const focusStudio = useCallback(() => dispatch({ type: 'FOCUS' }), []);
  const minimizeStudio = useCallback(() => dispatch({ type: 'MINIMIZE' }), []);

  const closeStudio = useCallback(() => {
    // Clean up all tabs — sessionStorage + IndexedDB images
    for (const tab of state.tabs) {
      clearSession(tab.sessionId);
      const imageKey = tab.sessionId === 'demo' ? 'demo' : tab.sessionId;
      deleteImage(imageKey).catch(() => {});
    }
    dispatch({ type: 'CLOSE_STUDIO' });
  }, [state.tabs]);

  const addTab = useCallback((tab: StudioTab) => {
    dispatch({ type: 'ADD_TAB', tab });
  }, []);

  const switchTab = useCallback((sessionId: string) => {
    dispatch({ type: 'SWITCH_TAB', sessionId });
  }, []);

  const closeTab = useCallback((sessionId: string) => {
    clearSession(sessionId);
    // Clean up IndexedDB image blob (demo key is 'demo', derivatives use sessionId)
    const imageKey = sessionId === 'demo' ? 'demo' : sessionId;
    deleteImage(imageKey).catch(() => {});
    dispatch({ type: 'CLOSE_TAB', sessionId });
  }, []);

  const activeTab = state.tabs.find((t) => t.sessionId === state.activeTabId);

  return (
    <StudioModeContext.Provider
      value={{
        sessionId: state.activeTabId,
        isFocused: state.isFocused,
        tabs: state.tabs,
        activeTabId: state.activeTabId,
        activeTab,
        openStudio,
        focusStudio,
        minimizeStudio,
        closeStudio,
        addTab,
        switchTab,
        closeTab,
      }}
    >
      {children}
    </StudioModeContext.Provider>
  );
}

export function useStudioMode(): StudioModeCtx {
  const ctx = useContext(StudioModeContext);
  if (!ctx) throw new Error('useStudioMode must be used within StudioModeProvider');
  return ctx;
}
