// useEventStream.ts
// React hook for consuming Cortex SSE events.
// Wraps EventSource with automatic reconnection and typed event handling.

'use client';

import { useEffect, useRef, useState, useCallback } from 'react';

export interface CortexEvent {
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseEventStreamOptions {
  /** SSE endpoint URL (default: <API_BASE>/v1/cortex/events/stream) */
  url?: string;
  /** Maximum events to keep in memory (default: 100) */
  maxEvents?: number;
  /** Reconnect delay in ms (default: 3000) */
  reconnectDelay?: number;
  /** Auto-connect on mount (default: true) */
  autoConnect?: boolean;
}

interface UseEventStreamResult {
  /** All received events (newest first) */
  events: CortexEvent[];
  /** Most recent event */
  latest: CortexEvent | null;
  /** Whether the SSE connection is active */
  connected: boolean;
  /** Manually connect */
  connect: () => void;
  /** Manually disconnect */
  disconnect: () => void;
}

export function useEventStream(options: UseEventStreamOptions = {}): UseEventStreamResult {
  const {
    url = `${API_BASE}/v1/cortex/events/stream`,
    maxEvents = 100,
    reconnectDelay = 3000,
    autoConnect = true,
  } = options;

  const [events, setEvents] = useState<CortexEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const disconnect = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (sourceRef.current) {
      sourceRef.current.close();
      sourceRef.current = null;
    }
    setConnected(false);
  }, []);

  const connect = useCallback(() => {
    disconnect();

    // Append auth token as query param — EventSource can't send custom headers
    let sseUrl = url;
    const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
    if (token) {
      const sep = sseUrl.includes('?') ? '&' : '?';
      sseUrl = `${sseUrl}${sep}token=${encodeURIComponent(token)}`;
    }

    const source = new EventSource(sseUrl);
    sourceRef.current = source;

    source.onopen = () => {
      setConnected(true);
    };

    // Listen to colon-format Cortex events (task:completed, goal:progress, etc.)
    const cortexEventTypes = [
      'task:completed', 'task:failed',
      'goal:progress', 'goal:completed',
      'agent:dispatched',
      'learning:experience',
      'digest:generated',
      'insight:generated',
      'notification:proactive',
      'alert:intelligence',
    ];

    for (const type of cortexEventTypes) {
      source.addEventListener(type, (e: MessageEvent) => {
        try {
          const event: CortexEvent = JSON.parse(e.data);
          setEvents((prev) => [event, ...prev].slice(0, maxEvents));
        } catch { /* ignore parse errors */ }
      });
    }

    // Catch-all: domain events (exchange.order_placed, cortex.execution_started, etc.)
    // arrive as unnamed SSE events and are caught by onmessage below.
    source.onmessage = (e: MessageEvent) => {
      try {
        const event: CortexEvent = JSON.parse(e.data);
        if (event.type === 'connected') return; // skip connection ping
        setEvents((prev) => [event, ...prev].slice(0, maxEvents));
      } catch { /* ignore */ }
    };

    source.onerror = () => {
      setConnected(false);
      source.close();
      sourceRef.current = null;
      // Auto-reconnect
      reconnectTimerRef.current = setTimeout(connect, reconnectDelay);
    };
  }, [url, maxEvents, reconnectDelay, disconnect]);

  useEffect(() => {
    if (autoConnect) {
      connect();
    }
    return disconnect;
  }, [autoConnect, connect, disconnect]);

  return {
    events,
    latest: events[0] ?? null,
    connected,
    connect,
    disconnect,
  };
}
