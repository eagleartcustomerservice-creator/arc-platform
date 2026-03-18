'use client';

import { useRef, useEffect, useState } from 'react';
import { configureApi, api } from '@arc/shared/lib/api-client';
import { useStreamingChat } from '../../hooks/useStreamingChat';
import CortexBrainViz from '../../components/CortexBrainViz';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function ConsolePage() {
  const { messages, isStreaming, currentStream, sessionId, sendMessage, resetSession } = useStreamingChat();
  const [input, setInput] = useState('');
  const [sessions, setSessions] = useState<any[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, currentStream]);

  // Load session list
  useEffect(() => {
    api.cortex.chatSessions().then((res: any) => {
      if (res?.sessions) setSessions(res.sessions);
    }).catch(() => {});
  }, [sessionId]);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || isStreaming) return;
    setInput('');
    await sendMessage(text);
  };

  return (
    <div className="flex h-[calc(100vh-var(--arc-topbar-height)-var(--arc-section-gap)*2)]">
      {/* ── Session Sidebar ─────────────────────────── */}
      <div className="w-48 shrink-0 border-r border-arc-border-1 bg-arc-bg-1 flex flex-col">
        <div className="p-3 border-b border-arc-border-1">
          <button
            onClick={resetSession}
            className="w-full px-3 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border hover:bg-arc-gold-border transition-colors"
          >
            + New Session
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {sessions.map((s: any) => (
            <button
              key={s.session_id}
              className={[
                'w-full text-left px-2 py-1.5 text-xs rounded transition-colors truncate',
                s.session_id === sessionId
                  ? 'bg-arc-gold-dim text-arc-gold-1'
                  : 'text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-2',
              ].join(' ')}
            >
              {s.session_id?.slice(0, 8)}...
            </button>
          ))}
          {sessions.length === 0 && (
            <p className="text-[10px] text-arc-text-3 px-2">No sessions</p>
          )}
        </div>
      </div>

      {/* ── Chat Area ───────────────────────────────── */}
      <div className="flex-1 flex flex-col">
        <div className="flex items-center justify-between px-4 py-3 border-b border-arc-border-1 bg-arc-bg-2">
          <div>
            <h1 className="text-lg font-bold text-arc-text-1 font-display">Cortex Console</h1>
            <p className="text-xs text-arc-text-3">
              Streaming chat interface
              {sessionId && <span className="ml-2 font-mono text-[10px]">Session: {sessionId.slice(0, 8)}</span>}
            </p>
          </div>
        </div>

        {/* ── Messages ────────────────────────────────── */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-4 space-y-4"
        >
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full gap-4">
              {/* ── Cortex Brain Visualization ─────────────── */}
              <div className="w-[280px] h-[280px] relative">
                <CortexBrainViz active={isStreaming} streamText={currentStream} />
              </div>
              {!isStreaming && (
                <div className="text-center">
                  <p className="text-lg font-bold text-arc-text-3 font-display">CORTEX</p>
                  <p className="text-sm text-arc-text-3 mt-1">Type a command or question below</p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    {['System status', 'List active goals', 'Show recent tasks', 'Memory stats'].map((cmd) => (
                      <button
                        key={cmd}
                        onClick={() => setInput(cmd)}
                        className="px-3 py-2 text-xs text-arc-text-3 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:text-arc-text-1 hover:border-arc-border-2 transition-colors"
                      >
                        {cmd}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={[
                  'max-w-[80%] rounded-[var(--arc-radius-card)] px-4 py-3',
                  msg.role === 'user'
                    ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                    : 'bg-arc-bg-3 text-arc-text-1 border border-arc-border-1',
                ].join(' ')}
              >
                <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-[10px] opacity-50">{new Date(msg.timestamp).toLocaleTimeString()}</span>
                  {msg.agent && <span className="text-[10px] text-arc-gold-1 font-mono">{msg.agent}</span>}
                </div>
              </div>
            </div>
          ))}

          {/* Streaming indicator with brain viz + live text */}
          {isStreaming && messages.length > 0 && (
            <div className="flex justify-start gap-3 items-start">
              {/* Inline mini brain viz */}
              <div className="w-16 h-16 shrink-0 rounded-[var(--arc-radius-button)] overflow-hidden border border-arc-gold-border bg-arc-black">
                <CortexBrainViz active={true} streamText={currentStream} />
              </div>
              <div className="max-w-[70%] bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-card)] px-4 py-3">
                {currentStream ? (
                  <p className="text-sm whitespace-pre-wrap">
                    {currentStream}
                    <span className="inline-block w-1.5 h-4 bg-arc-gold-1 animate-pulse ml-0.5" />
                  </p>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 bg-arc-gold-1 rounded-full animate-bounce [animation-delay:0ms]" />
                    <span className="w-1.5 h-1.5 bg-arc-gold-1 rounded-full animate-bounce [animation-delay:150ms]" />
                    <span className="w-1.5 h-1.5 bg-arc-gold-1 rounded-full animate-bounce [animation-delay:300ms]" />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ── Input Bar ─────────────────────────────────── */}
        <div className="flex gap-0 bg-arc-bg-2 border-t border-arc-border-1">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSend()}
            placeholder="Send a command to Cortex..."
            disabled={isStreaming}
            className="flex-1 bg-transparent px-4 py-3 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none disabled:opacity-50"
          />
          <button
            onClick={handleSend}
            disabled={isStreaming || !input.trim()}
            className="px-6 py-3 text-sm font-medium text-arc-gold-1 hover:bg-arc-gold-dim transition-colors disabled:opacity-30"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
