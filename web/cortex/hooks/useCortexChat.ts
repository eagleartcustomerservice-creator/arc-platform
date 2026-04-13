'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { api } from '@arc/shared/lib/api-client';
import type { PendingAction } from '../components/ActionConfirmBubble';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  agent?: string;
  actions?: string[];
  data?: Record<string, unknown>;
  timestamp: string;
}

export interface ChatSession {
  session_id: string;
  created_at: string;
  last_message_at?: string;
  last_active?: string;
  preview: string;
}

interface UseCortexChatResult {
  messages: ChatMessage[];
  isStreaming: boolean;
  currentStream: string;
  sessionId: string | null;
  sessions: ChatSession[];
  sendMessage: (text: string) => Promise<void>;
  confirmAction: (pendingAction: PendingAction) => Promise<void>;
  cancelAction: () => void;
  loadSession: (sessionId: string) => Promise<void>;
  newChat: () => void;
  deleteSession: (sessionId: string) => Promise<void>;
  refreshSessions: () => Promise<void>;
}

let msgCounter = 0;

export function useCortexChat(): UseCortexChatResult {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [currentStream, setCurrentStream] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const refreshSessions = useCallback(async () => {
    try {
      const res = await api.cortex.chatSessions();
      setSessions(Array.isArray(res?.sessions) ? res.sessions : Array.isArray(res) ? res : []);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { refreshSessions(); }, [refreshSessions]);

  const sendMessage = useCallback(async (text: string) => {
    const userMsg: ChatMessage = {
      id: `msg-${++msgCounter}`,
      role: 'user',
      content: text,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsStreaming(true);
    setCurrentStream('');

    try {
      const res = await api.cortex.chatStream(text, sessionId ?? undefined);

      if (!res.ok || !res.body) {
        const result = await api.cortex.chat(text, sessionId ?? undefined);
        const assistantMsg: ChatMessage = {
          id: `msg-${++msgCounter}`,
          role: 'assistant',
          content: result.response ?? result.summary ?? 'No response',
          agent: result.agent,
          actions: result.actions,
          data: result.data,
          timestamp: new Date().toISOString(),
        };
        if (result.session_id) setSessionId(result.session_id);
        setMessages((prev) => [...prev, assistantMsg]);
        setIsStreaming(false);
        refreshSessions();
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let finalData: Record<string, unknown> | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data: ')) continue;
          const payload = trimmed.slice(6);
          try {
            const parsed = JSON.parse(payload);
            if (parsed.session_id && !parsed.text) {
              setSessionId(parsed.session_id);
            } else if (parsed.text !== undefined) {
              accumulated += parsed.text;
              setCurrentStream(accumulated);
            } else if (parsed.ok !== undefined) {
              finalData = parsed;
              if (parsed.session_id) setSessionId(parsed.session_id);
            } else if (parsed.error) {
              accumulated += `\n[Error: ${parsed.error}]`;
              setCurrentStream(accumulated);
            }
          } catch { /* ignore malformed */ }
        }
      }

      const assistantMsg: ChatMessage = {
        id: `msg-${++msgCounter}`,
        role: 'assistant',
        content: accumulated || (finalData?.response as string) || 'No response',
        agent: finalData?.agent as string | undefined,
        actions: finalData?.actions as string[] | undefined,
        data: finalData?.data as Record<string, unknown> | undefined,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      refreshSessions();
    } catch (err) {
      const errMsg: ChatMessage = {
        id: `msg-${++msgCounter}`,
        role: 'assistant',
        content: `Connection error: ${(err as Error).message}`,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsStreaming(false);
      setCurrentStream('');
    }
  }, [sessionId, refreshSessions]);

  const confirmAction = useCallback(async (pendingAction: PendingAction) => {
    // Clear the pendingAction from the last assistant message
    setMessages((prev) => prev.map((m, i) =>
      i === prev.length - 1 && m.role === 'assistant'
        ? { ...m, data: (({ pendingAction: _p, ...rest }) => rest)(m.data ?? {}) }
        : m,
    ));

    const userMsg: ChatMessage = {
      id: `msg-${++msgCounter}`,
      role: 'user',
      content: `Confirm: ${pendingAction.summary}`,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsStreaming(true);
    setCurrentStream('');

    try {
      const result = await api.cortex.confirmAction(
        `Confirm: ${pendingAction.summary}`,
        sessionId ?? undefined,
        pendingAction,
      );
      if (result.session_id) setSessionId(result.session_id);
      const assistantMsg: ChatMessage = {
        id: `msg-${++msgCounter}`,
        role: 'assistant',
        content: result.response ?? result.summary ?? 'Done.',
        agent: result.agent,
        actions: result.actions,
        data: result.data,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
      await refreshSessions();
    } catch {
      const errMsg: ChatMessage = {
        id: `msg-${++msgCounter}`,
        role: 'assistant',
        content: 'Action failed. Please try again.',
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsStreaming(false);
    }
  }, [sessionId, refreshSessions]);

  const cancelAction = useCallback(() => {
    setMessages((prev) => prev.map((m, i) =>
      i === prev.length - 1 && m.role === 'assistant'
        ? { ...m, data: (({ pendingAction: _p, ...rest }) => rest)(m.data ?? {}) }
        : m,
    ));
  }, []);

  const loadSession = useCallback(async (sid: string) => {
    try {
      const res = await api.cortex.chatSessionDetail(sid);
      // Backend returns { history: [{role, content, timestamp}] } — map to ChatMessage[]
      const history = Array.isArray(res?.history) ? res.history : Array.isArray(res?.messages) ? res.messages : [];
      const msgs: ChatMessage[] = history.map((turn: any, i: number) => ({
        id: turn.id || `hist-${i}`,
        role: turn.role,
        content: turn.content,
        agent: turn.agent,
        actions: turn.actions,
        data: turn.data,
        timestamp: turn.timestamp || new Date().toISOString(),
      }));
      setMessages(msgs);
      setSessionId(sid);
    } catch { /* ignore */ }
  }, []);

  const newChat = useCallback(() => {
    if (abortRef.current) abortRef.current.abort();
    setMessages([]);
    setSessionId(null);
    setCurrentStream('');
    setIsStreaming(false);
  }, []);

  const deleteSession = useCallback(async (sid: string) => {
    try {
      await api.cortex.chatSessionDelete(sid);
      if (sessionId === sid) newChat();
      await refreshSessions();
    } catch { /* ignore */ }
  }, [sessionId, newChat, refreshSessions]);

  return {
    messages,
    isStreaming,
    currentStream,
    sessionId,
    sessions,
    sendMessage,
    confirmAction,
    cancelAction,
    loadSession,
    newChat,
    deleteSession,
    refreshSessions,
  };
}
