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
import type { CanvasItem, CardState, HealthResponse } from './client';

export type { CanvasItem, CardState };

export interface PyramidCard {
  id: string;
  text: string;
  domain: string;
  card_state: CardState;
  confidence: number;
}

export type PersonalAIHealth = HealthResponse;

export interface PersonalAIState {
  sessionId: string | null;
  cards: PyramidCard[];
  inbox: CanvasItem[];
  storyboard: CanvasItem[];
  announcement: string | null;
  health: PersonalAIHealth;
  canvasOpen: boolean;

  ingest: (text: string) => Promise<void>;
  reason: () => Promise<void>;
  fetchHealth: () => Promise<void>;
  fetchInbox: () => Promise<void>;
  deleteCard: (id: string) => void;
  updateCard: (id: string, text: string) => void;
  commitToStoryboard: (outputId: string) => void;
  newSession: () => void;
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
  const [inbox, setInbox]               = useState<CanvasItem[]>([]);
  const [storyboard, setStoryboard]     = useState<CanvasItem[]>([]);
  const [announcement, setAnnouncement] = useState<string | null>(null);
  const [health, setHealth]             = useState<PersonalAIHealth>(DEFAULT_HEALTH);
  const [canvasOpen, setCanvasOpen]     = useState(false);
  const sessionIdRef                    = useRef<string | null>(null);
  const inboxRef                        = useRef<CanvasItem[]>([]);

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

  const fetchInboxFn = useCallback(async () => {
    try {
      const items = await client.fetchInbox();
      inboxRef.current = [...inboxRef.current, ...items];
      setInbox((prev) => [...prev, ...items]);
    } catch (err) {
      console.error('[PersonalAI] fetchInbox failed:', err);
    }
  }, []);

  const reasonFn = useCallback(async () => {
    if (!sessionIdRef.current) return;
    try {
      await client.reason(sessionIdRef.current);
      setAnnouncement(null);
      const items = await client.fetchInbox();
      inboxRef.current = [...inboxRef.current, ...items];
      setInbox((prev) => [...prev, ...items]);
    } catch (err) {
      console.error('[PersonalAI] reason failed:', err);
    }
  }, []);

  const deleteCardFn = useCallback((id: string) => {
    setCards((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const updateCardFn = useCallback((id: string, text: string) => {
    if (!text.trim()) return;
    setCards((prev) => prev.map((c) => c.id === id ? { ...c, text } : c));
  }, []);

  const commitToStoryboardFn = useCallback((outputId: string) => {
    const item = inboxRef.current.find((i) => i.output_id === outputId);
    if (!item) return;
    setStoryboard((s) => [...s, item]);
  }, []);

  const newSessionFn = useCallback(() => {
    sessionIdRef.current = null;
    setSessionId(null);
    setCards([]);
    setAnnouncement(null);
  }, []);

  const dismissAnnouncementFn = useCallback(() => setAnnouncement(null), []);
  const openCanvasFn          = useCallback(() => setCanvasOpen(true), []);
  const closeCanvasFn         = useCallback(() => setCanvasOpen(false), []);

  const value: PersonalAIState = {
    sessionId,
    cards,
    inbox,
    storyboard,
    announcement,
    health,
    canvasOpen,
    ingest:               ingestFn,
    reason:               reasonFn,
    fetchHealth:          fetchHealthFn,
    fetchInbox:           fetchInboxFn,
    deleteCard:           deleteCardFn,
    updateCard:           updateCardFn,
    commitToStoryboard:   commitToStoryboardFn,
    newSession:           newSessionFn,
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
