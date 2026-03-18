'use client';

import { useState, useCallback, useRef } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  agent?: string;
  actions?: string[];
  data?: Record<string, unknown>;
  timestamp: string;
}

interface UseStreamingChatOptions {
  /** Portal scope ID — sent to backend for system-prompt selection + guardrails */
  scope?: string;
}

interface UseStreamingChatResult {
  messages: ChatMessage[];
  isStreaming: boolean;
  currentStream: string;
  sessionId: string | null;
  sendMessage: (text: string) => Promise<void>;
  resetSession: () => void;
}

let msgCounter = 0;

export function useStreamingChat(options?: UseStreamingChatOptions): UseStreamingChatResult {
  const scope = options?.scope;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [currentStream, setCurrentStream] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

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
      const res = await api.cortex.chatStream(text, sessionId ?? undefined, scope);

      if (!res.ok || !res.body) {
        // Fallback to non-streaming
        const result = await api.cortex.chat(text, sessionId ?? undefined, scope);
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
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let finalData: any = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('event: ')) {
            // SSE event type — handled in data line
          } else if (trimmed.startsWith('data: ')) {
            const payload = trimmed.slice(6);
            try {
              const parsed = JSON.parse(payload);

              if (parsed.session_id && !parsed.text) {
                // Session event
                setSessionId(parsed.session_id);
              } else if (parsed.text !== undefined) {
                // Token event
                accumulated += parsed.text;
                setCurrentStream(accumulated);
              } else if (parsed.ok !== undefined) {
                // Done event
                finalData = parsed;
                if (parsed.session_id) setSessionId(parsed.session_id);
              } else if (parsed.error) {
                accumulated += `\n[Error: ${parsed.error}]`;
                setCurrentStream(accumulated);
              }
            } catch { /* ignore malformed */ }
          }
        }
      }

      const assistantMsg: ChatMessage = {
        id: `msg-${++msgCounter}`,
        role: 'assistant',
        content: accumulated || finalData?.response || 'No response',
        agent: finalData?.agent,
        actions: finalData?.actions,
        data: finalData?.data,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      // Error fallback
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
  }, [sessionId, scope]);

  const resetSession = useCallback(() => {
    if (abortRef.current) abortRef.current.abort();
    setMessages([]);
    setSessionId(null);
    setCurrentStream('');
    setIsStreaming(false);
  }, []);

  return { messages, isStreaming, currentStream, sessionId, sendMessage, resetSession };
}
