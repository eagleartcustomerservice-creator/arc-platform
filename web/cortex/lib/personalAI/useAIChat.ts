'use client';

import { useState, useEffect, useCallback } from 'react';
import { usePersonalAI } from './usePersonalAI';
import type { AIAlert, ActionTaken } from './aiChatClient';
import {
  sendMessage as apiSendMessage,
  getAlerts,
  dismissAlert as apiDismissAlert,
  triggerScan as apiTriggerScan,
  clearConversation as apiClearConversation,
} from './aiChatClient';

export interface AIChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: ActionTaken[];
}

export interface UseAIChatReturn {
  messages: AIChatMessage[];
  alerts: AIAlert[];
  sending: boolean;
  error: string | null;
  sendMessage: (text: string) => Promise<void>;
  dismissAlert: (id: string) => Promise<void>;
  triggerScan: () => Promise<void>;
  clearConversation: () => Promise<void>;
}

export function useAIChat(): UseAIChatReturn {
  const { sessionId } = usePersonalAI();
  const [messages, setMessages] = useState<AIChatMessage[]>([]);
  const [alerts, setAlerts] = useState<AIAlert[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAlerts = useCallback(async () => {
    try {
      setAlerts(await getAlerts());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  const sendMessage = useCallback(
    async (text: string) => {
      if (!sessionId) {
        setError('Session not ready — please interact with the canvas first.');
        return;
      }
      if (!text.trim()) return;
      setError(null);
      setSending(true);
      setMessages((prev) => [...prev, { id: `${Date.now()}-user`, role: 'user', content: text }]);
      try {
        const resp = await apiSendMessage(sessionId, text);
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-assistant`,
            role: 'assistant',
            content: resp.reply,
            actions: resp.actions_taken.length > 0 ? resp.actions_taken : undefined,
          },
        ]);
        await fetchAlerts();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        setMessages((prev) => prev.slice(0, -1));
      } finally {
        setSending(false);
      }
    },
    [sessionId, fetchAlerts],
  );

  const dismissAlertFn = useCallback(async (id: string) => {
    setError(null);
    try {
      await apiDismissAlert(id);
      setAlerts((prev) => prev.filter((a) => a.id !== id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const triggerScanFn = useCallback(async () => {
    setError(null);
    try {
      await apiTriggerScan();
      await fetchAlerts();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [fetchAlerts]);

  const clearConversationFn = useCallback(async () => {
    if (!sessionId) return;
    setError(null);
    try {
      await apiClearConversation(sessionId);
      setMessages([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [sessionId]);

  return {
    messages,
    alerts,
    sending,
    error,
    sendMessage,
    dismissAlert: dismissAlertFn,
    triggerScan: triggerScanFn,
    clearConversation: clearConversationFn,
  };
}
