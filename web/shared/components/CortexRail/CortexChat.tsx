'use client';

import { useRef, useEffect, useState, type FormEvent } from 'react';
import { useStreamingChat } from '@arc/shared/hooks/useStreamingChat';
import { CortexChatMessage } from './CortexChatMessage';
import { useCortexRail } from './useCortexRail';

const DEFAULT_STARTERS = ['Show stalled deals', 'Quality alerts today', 'Revenue summary'];
const DEFAULT_PLACEHOLDER = 'Ask Cortex...';

export function CortexChat() {
  const { scope, scopeId } = useCortexRail();
  const { messages, isStreaming, currentStream, sendMessage, resetSession } = useStreamingChat({ scope: scopeId });
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);

  const starters = scope?.starters ?? DEFAULT_STARTERS;
  const placeholder = scope?.placeholder ?? DEFAULT_PLACEHOLDER;
  const emptyMessage = scope
    ? `Ask ${scope.name} about ${scope.subtitle.replace(/assistant$/, '').trim()}.`
    : 'Ask Cortex anything about the platform.';

  // Auto-scroll to bottom on new messages or streaming
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, currentStream]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || isStreaming) return;
    setInput('');
    sendMessage(text);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Message area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {messages.length === 0 && !isStreaming && (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <p className="text-sm text-arc-text-3 mb-2">{emptyMessage}</p>
            <div className="flex flex-wrap gap-2 justify-center">
              {starters.map((q) => (
                <button
                  key={q}
                  onClick={() => sendMessage(q)}
                  className="px-3 py-1.5 text-xs text-arc-text-2 bg-arc-bg-3 border border-arc-border-1 rounded-full hover:border-arc-gold-border hover:text-arc-gold-1 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <CortexChatMessage key={msg.id} message={msg} />
        ))}

        {/* Streaming indicator */}
        {isStreaming && currentStream && (
          <div className="flex justify-start mb-3">
            <div className="max-w-[85%] px-3 py-2 rounded-xl rounded-bl-sm bg-arc-gold-dim border border-arc-gold-border text-sm text-arc-text-1 leading-relaxed">
              <p className="whitespace-pre-wrap">{currentStream}</p>
              <span className="inline-block w-1.5 h-4 bg-arc-gold-1 animate-pulse ml-0.5 align-middle" />
            </div>
          </div>
        )}

        {isStreaming && !currentStream && (
          <div className="flex justify-start mb-3">
            <div className="px-3 py-2 rounded-xl rounded-bl-sm bg-arc-gold-dim border border-arc-gold-border">
              <div className="flex gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-arc-gold-1 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-arc-gold-1 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-arc-gold-1 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Input footer */}
      <form
        onSubmit={handleSubmit}
        className="shrink-0 border-t border-arc-border-1 px-3 py-2 flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={placeholder}
          disabled={isStreaming}
          className="flex-1 bg-arc-bg-3 border border-arc-border-1 rounded-lg px-3 py-2 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-border disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={isStreaming || !input.trim()}
          className="p-2 rounded-lg bg-arc-gold-dim text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-black transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          aria-label="Send message"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </button>
      </form>
    </div>
  );
}
