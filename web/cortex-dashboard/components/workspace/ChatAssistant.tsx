'use client';

import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useStreamingChat } from '@arc/shared/hooks/useStreamingChat';

interface ChatAssistantProps {
  contextEntityId?: string;
}

export function ChatAssistant({ contextEntityId }: ChatAssistantProps) {
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState('');
  const { messages, isStreaming, currentStream, sendMessage } = useStreamingChat();

  const handleSubmit = useCallback(() => {
    const text = input.trim();
    if (!text || isStreaming) return;

    // Prepend entity context if available
    const contextPrefix = contextEntityId ? `[Context: entity ${contextEntityId}] ` : '';
    sendMessage(contextPrefix + text);
    setInput('');
    if (!expanded) setExpanded(true);
  }, [input, isStreaming, contextEntityId, sendMessage, expanded]);

  return (
    <div className="border-t border-arc-border-1 bg-arc-bg-1/80 backdrop-blur-sm">
      {/* Expanded chat history */}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 200 }}
            exit={{ height: 0 }}
            className="overflow-hidden border-b border-arc-border-1"
          >
            <div className="h-full overflow-y-auto p-3 space-y-2">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={[
                      'max-w-[70%] rounded-[var(--arc-radius-button)] px-3 py-1.5 text-xs',
                      msg.role === 'user'
                        ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                        : 'bg-arc-bg-3 text-arc-text-1 border border-arc-border-1',
                    ].join(' ')}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}
              {isStreaming && currentStream && (
                <div className="flex justify-start">
                  <div className="max-w-[70%] rounded-[var(--arc-radius-button)] px-3 py-1.5 text-xs bg-arc-bg-3 text-arc-text-1 border border-arc-border-1">
                    {currentStream}
                    <span className="inline-block w-1 h-3 ml-0.5 bg-arc-gold-1 animate-pulse" />
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input bar */}
      <div className="flex items-center gap-2 px-4 py-2">
        <button
          onClick={() => setExpanded(!expanded)}
          className="shrink-0 text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
        >
          {expanded ? '▼' : '▲'}
        </button>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit(); }}
          placeholder={contextEntityId ? `Ask about ${contextEntityId.slice(0, 12)}...` : 'Ask Cortex...'}
          className="flex-1 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-3 py-1.5 text-xs text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none"
        />
        <button
          onClick={handleSubmit}
          disabled={isStreaming || !input.trim()}
          className="shrink-0 rounded-[var(--arc-radius-button)] border border-arc-gold-border bg-arc-gold-dim px-3 py-1.5 text-[10px] font-semibold text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-bg-1 transition-colors disabled:opacity-40"
        >
          Send
        </button>
      </div>
    </div>
  );
}
