'use client';

import { useState, useRef, useEffect } from 'react';
import { useAIChat } from '@/lib/personalAI/useAIChat';

export function AIChatSidebar() {
  const {
    messages, alerts, sending, error,
    sendMessage, dismissAlert, triggerScan, clearConversation,
  } = useAIChat();
  const [draft, setDraft] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setDraft('');
    try {
      await sendMessage(text);
    } catch {
      // error is surfaced via the hook's error state
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const visibleAlerts = alerts.filter((a) => a.severity === 'warn' || a.severity === 'critical');

  return (
    <div className="w-[300px] shrink-0 border-l border-white/10 flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-3 h-8 border-b border-white/10 shrink-0">
        <span className="text-[11px] font-semibold text-cyan-400">✦ Cortex AI</span>
        <div className="flex items-center gap-3">
          <button
            onClick={triggerScan}
            className="text-[9px] uppercase tracking-widest text-arc-text-3 hover:text-arc-text-1 transition-colors"
            title="Run AI insight scan"
          >
            Scan
          </button>
          <button
            onClick={clearConversation}
            className="text-[9px] uppercase tracking-widest text-arc-text-3 hover:text-arc-text-1 transition-colors"
            title="Clear conversation"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Alert banners — warn and critical only */}
      {visibleAlerts.length > 0 && (
        <div className="shrink-0 flex flex-col gap-1 p-2">
          {visibleAlerts.map((alert) => (
            <div
              key={alert.id}
              className={[
                'flex items-start justify-between gap-2 rounded px-2 py-1.5 text-[10px]',
                alert.severity === 'critical'
                  ? 'border border-red-500/30 bg-red-950/40 text-red-300'
                  : 'border border-yellow-500/30 bg-yellow-950/40 text-yellow-200',
              ].join(' ')}
            >
              <span>{alert.message}</span>
              <button
                onClick={() => dismissAlert(alert.id)}
                className="shrink-0 text-[9px] opacity-60 hover:opacity-100 transition-opacity leading-none"
                aria-label={`dismiss alert: ${alert.message}`}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Message thread */}
      <div className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-2 min-h-0">
        {messages.length === 0 && (
          <p className="text-[11px] text-arc-text-3 text-center mt-8">
            Ask about your finances, calendar, or routine.
          </p>
        )}
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={['flex flex-col gap-0.5', msg.role === 'user' ? 'items-end' : 'items-start'].join(' ')}
          >
            <div
              className={[
                'rounded-lg px-3 py-2 text-[11px] max-w-[90%] leading-relaxed',
                msg.role === 'user'
                  ? 'bg-white/10 text-arc-text-1'
                  : 'bg-cyan-950/40 text-arc-text-1 border border-cyan-500/10',
              ].join(' ')}
            >
              {msg.content}
            </div>
            {msg.actions && msg.actions.length > 0 && (
              <div className="flex flex-col gap-0.5 px-1">
                {msg.actions.map((a, j) => (
                  <span key={j} className="text-[10px] text-arc-text-3">
                    ✓ {a.description}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {sending && (
          <div className="flex items-start">
            <div className="rounded-lg px-3 py-2 text-[11px] bg-cyan-950/40 border border-cyan-500/10 text-arc-text-3">
              …
            </div>
          </div>
        )}
        {error && (
          <p className="text-[10px] text-red-400 text-center px-2">{error}</p>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="shrink-0 border-t border-white/10 p-2 flex gap-2">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          aria-label="Message Cortex AI"
          placeholder="Ask anything…"
          rows={2}
          disabled={sending}
          className="flex-1 resize-none rounded border border-white/10 bg-white/5 px-2 py-1.5 text-[11px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-cyan-500/40 transition-colors disabled:opacity-50"
        />
        <button
          onClick={handleSend}
          disabled={sending || !draft.trim()}
          className="shrink-0 self-end px-3 py-1.5 rounded text-[10px] bg-cyan-900/40 text-cyan-300 border border-cyan-500/20 hover:bg-cyan-900/60 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Send
        </button>
      </div>
    </div>
  );
}
