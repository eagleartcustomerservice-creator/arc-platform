'use client';

import { useState, useEffect, useRef, type FormEvent } from 'react';
import { useStreamingChat } from '@arc/shared/hooks/useStreamingChat';
import { useEventStream } from '@arc/shared/hooks/useEventStream';

type Tab = 'chat' | 'insights';

export function CortexPanel() {
  const [tab, setTab] = useState<Tab>('chat');
  const [collapsed, setCollapsed] = useState(true);

  // Cmd+Shift+K toggle
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'K') {
        e.preventDefault();
        setCollapsed((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        className="fixed right-4 bottom-4 z-40 w-12 h-12 rounded-full bg-arc-gold-dim border border-arc-gold-border flex items-center justify-center hover:bg-arc-gold-1 hover:text-arc-black transition-colors shadow-[var(--arc-shadow-gold-glow)]"
        title="Open Cortex (⌘⇧K)"
      >
        <svg className="w-5 h-5 text-arc-gold-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
        </svg>
      </button>
    );
  }

  return (
    <div className="fixed right-4 bottom-4 z-40 w-[380px] h-[600px] max-h-[80vh] rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-1 shadow-[var(--arc-shadow-panel)] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-arc-border-1 bg-arc-bg-2 shrink-0">
        <div className="flex items-center gap-2">
          <svg className="w-4 h-4 text-arc-gold-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
          </svg>
          <span className="text-sm font-semibold text-arc-text-1">Cortex</span>
        </div>
        <div className="flex items-center gap-1">
          {(['chat', 'insights'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`text-xs px-2.5 py-1 rounded-[var(--arc-radius-small)] transition-colors ${tab === t ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-3 hover:text-arc-text-2'}`}>
              {t === 'chat' ? 'Chat' : 'Insights'}
            </button>
          ))}
          <button onClick={() => setCollapsed(true)} className="ml-2 p-1 rounded text-arc-text-3 hover:text-arc-text-1 transition-colors">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
            </svg>
          </button>
        </div>
      </div>

      {tab === 'chat' ? <CortexChatTab /> : <CortexInsightsTab />}
    </div>
  );
}

function CortexChatTab() {
  const { messages, isStreaming, currentStream, sendMessage } = useStreamingChat();
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, currentStream]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;
    sendMessage(input.trim());
    setInput('');
  }

  return (
    <>
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {messages.length === 0 && !isStreaming && (
          <p className="text-xs text-arc-text-3 text-center pt-8">Ask Cortex about your platform.</p>
        )}
        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] px-3 py-2 rounded-xl text-sm ${
              msg.role === 'user' ? 'bg-arc-bg-3 text-arc-text-1' : 'bg-arc-gold-dim border border-arc-gold-border text-arc-text-1'
            }`}>
              <p className="whitespace-pre-wrap">{msg.content}</p>
            </div>
          </div>
        ))}
        {isStreaming && currentStream && (
          <div className="flex justify-start">
            <div className="max-w-[85%] px-3 py-2 rounded-xl bg-arc-gold-dim border border-arc-gold-border text-sm">
              <p className="whitespace-pre-wrap">{currentStream}</p>
              <span className="inline-block w-1.5 h-4 bg-arc-gold-1 animate-pulse ml-0.5" />
            </div>
          </div>
        )}
      </div>
      <form onSubmit={handleSubmit} className="shrink-0 border-t border-arc-border-1 px-3 py-2 flex items-center gap-2">
        <input type="text" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask Cortex..."
          disabled={isStreaming} className="flex-1 bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 outline-none focus:border-arc-gold-border" />
        <button type="submit" disabled={isStreaming || !input.trim()} className="p-2 rounded-lg bg-arc-gold-dim text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-black transition-colors disabled:opacity-30">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
          </svg>
        </button>
      </form>
    </>
  );
}

function CortexInsightsTab() {
  const { events, connected } = useEventStream({ autoConnect: true });

  return (
    <div className="flex-1 overflow-y-auto px-3 py-3">
      <div className="flex items-center gap-2 mb-3">
        <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-arc-success' : 'bg-arc-danger animate-pulse'}`} />
        <span className="text-[10px] text-arc-text-3 uppercase tracking-wider">{connected ? 'Live' : 'Reconnecting...'}</span>
      </div>
      {events.length === 0 ? (
        <p className="text-xs text-arc-text-3 text-center pt-8">No insights yet.</p>
      ) : (
        events.slice(0, 30).map((evt, i) => (
          <div key={`${evt.timestamp}-${i}`} className="mb-2 px-3 py-2 rounded-lg bg-arc-bg-2 border border-arc-border-1">
            <p className="text-xs font-medium text-arc-text-2">{evt.type}</p>
            <p className="text-[10px] text-arc-text-3 mt-0.5">{new Date(evt.timestamp).toLocaleTimeString()}</p>
          </div>
        ))
      )}
    </div>
  );
}
