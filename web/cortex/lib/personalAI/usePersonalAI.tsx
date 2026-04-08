'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import * as client from './client';
import type { HealthResponse } from './client';

export interface PyramidCard {
  id: string;
  text: string;
  domain: string;
  card_state: string;
  confidence: number;
}

export type PersonalAIHealth = HealthResponse;

export interface PersonalAIState {
  sessionId: string | null;
  cards: PyramidCard[];
  announcement: string | null;
  health: PersonalAIHealth;
  canvasOpen: boolean;
  ingest: (text: string) => Promise<void>;
  reason: () => Promise<void>;
  fetchHealth: () => Promise<void>;
  dismissAnnouncement: () => void;
  openCanvas: () => void;
  closeCanvas: () => void;
}

const DEFAULT_HEALTH: PersonalAIHealth = {
  online: false,
  ollama_available: false,
  active_sessions: 0,
  mode: 'offline',
};

const Context = createContext<PersonalAIState | null>(null);

export function PersonalAIProvider({ children }: { children: ReactNode }) {
  const [sessionId, setSessionId]       = useState<string | null>(null);
  const [cards, setCards]               = useState<PyramidCard[]>([]);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [health, setHealth]             = useState<PersonalAIHealth>(DEFAULT_HEALTH);
  const [canvasOpen, setCanvasOpen]     = useState(false);
  const sessionIdRef                    = useRef<string | null>(null);

  const fetchHealthFn = useCallback(async () => {
    try {
      const data = await client.fetchHealth();
      setHealth(data);
    } catch {
      setHealth((h) => ({ ...h, online: false }));
    }
  }, []);

  useEffect(() => {
    fetchHealthFn();
    const id = setInterval(fetchHealthFn, 30_000);
    return () => clearInterval(id);
  }, [fetchHealthFn]);

  const ingestFn = useCallback(async (text: string) => {
    try {
      const data = await client.ingest(text, sessionIdRef.current);
      if (data.session_id && !sessionIdRef.current) {
        sessionIdRef.current = data.session_id;
        setSessionId(data.session_id);
      }
      const item = data.item;
      setCards((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${Math.random()}`,
          text: item.text,
          domain: item.domain,
          card_state: item.card_state,
          confidence: item.confidence,
        },
      ]);
      if (data.announcement) {
        setAnnouncement(data.announcement);
      }
    } catch (err) {
      console.error('[PersonalAI] ingest failed:', err);
    }
  }, []);

  const reasonFn = useCallback(async () => {
    if (!sessionIdRef.current) return;
    try {
      await client.reason(sessionIdRef.current);
      setAnnouncement(null);
    } catch (err) {
      console.error('[PersonalAI] reason failed:', err);
    }
  }, []);

  const dismissAnnouncementFn = useCallback(() => setAnnouncement(null), []);
  const openCanvasFn          = useCallback(() => setCanvasOpen(true), []);
  const closeCanvasFn         = useCallback(() => setCanvasOpen(false), []);

  const value: PersonalAIState = {
    sessionId,
    cards,
    announcement,
    health,
    canvasOpen,
    ingest:               ingestFn,
    reason:               reasonFn,
    fetchHealth:          fetchHealthFn,
    dismissAnnouncement:  dismissAnnouncementFn,
    openCanvas:           openCanvasFn,
    closeCanvas:          closeCanvasFn,
  };

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePersonalAI(): PersonalAIState {
  const ctx = useContext(Context);
  if (!ctx) throw new Error('usePersonalAI must be used within PersonalAIProvider');
  return ctx;
}
