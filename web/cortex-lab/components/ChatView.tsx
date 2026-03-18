'use client';

import { useEffect, useRef, useState } from 'react';
import { useCortexChat } from '../hooks/useCortexChat';
import { SessionSidebar } from './SessionSidebar';
import { MessageBubble } from './MessageBubble';
import { ChatInput } from './ChatInput';
import CortexBrainViz from './CortexBrainViz';
import { useEventStream } from '../../shared/hooks/useEventStream';

export function ChatView() {
  const [showInput, setShowInput] = useState(false);
  const conversationCollapsed = !showInput;
  const inputIdleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const {
    messages,
    isStreaming,
    currentStream,
    sessionId,
    sessions,
    sendMessage,
    loadSession,
    newChat,
    deleteSession,
  } = useCortexChat();

  const scrollRef = useRef<HTMLDivElement>(null);
  const eventStream = useEventStream();

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, currentStream]);

  // Show input when streaming or messages arrive, auto-hide after 30s idle
  useEffect(() => {
    if (isStreaming || messages.length > 0) {
      setShowInput(true);
      if (inputIdleTimer.current) clearTimeout(inputIdleTimer.current);
      inputIdleTimer.current = setTimeout(() => setShowInput(false), 30_000);
    }
    return () => { if (inputIdleTimer.current) clearTimeout(inputIdleTimer.current); };
  }, [isStreaming, messages.length]);

  const toggleInput = () => {
    const next = !showInput;
    setShowInput(next);
    if (inputIdleTimer.current) clearTimeout(inputIdleTimer.current);
    if (next) {
      inputIdleTimer.current = setTimeout(() => setShowInput(false), 30_000);
    }
  };

  const revealInput = () => {
    setShowInput(true);
    if (inputIdleTimer.current) clearTimeout(inputIdleTimer.current);
    inputIdleTimer.current = setTimeout(() => setShowInput(false), 30_000);
  };

  return (
    <div className="flex h-full">
      <SessionSidebar
        sessions={sessions}
        activeSessionId={sessionId}
        onSelect={loadSession}
        onNewChat={newChat}
        onDelete={deleteSession}
      />

      {/* ── Center column — Tesseract + footer input ──── */}
      <div className="flex-1 min-w-0 flex flex-col relative" onDoubleClick={toggleInput}>
        {/* Matrix + Tesseract background */}
        <div className="absolute inset-0 z-0 overflow-hidden">
          <CortexBrainViz
            active={isStreaming}
            streamText={currentStream}
            showCube
            eventStream={eventStream}
            chatBarVisible={showInput}
          />
        </div>

        {/* Spacer to push input to bottom */}
        <div className="flex-1" />

        {/* Footer input — slides up on interaction, auto-hides when idle */}
        <div
          className="relative z-10 transition-all duration-500 ease-in-out"
          style={{
            opacity: showInput ? 1 : 0,
            transform: showInput ? 'translateY(0)' : 'translateY(20px)',
            pointerEvents: showInput ? 'auto' : 'none',
          }}
        >
          <ChatInput onSend={(msg) => { sendMessage(msg); revealInput(); }} disabled={isStreaming} />
        </div>
      </div>

      {/* ── Right rail — Conversation (Collapsible) ──── */}
      {conversationCollapsed ? (
        <div className="flex w-10 shrink-0 flex-col items-center border-l border-arc-border-1 bg-arc-bg-1 py-3">
          <button
            onClick={() => revealInput()}
            className="rounded p-1.5 text-arc-text-3 hover:bg-arc-bg-3 hover:text-arc-text-1"
            aria-label="Expand conversation panel"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
        </div>
      ) : (
        <div className="w-[380px] shrink-0 flex flex-col border-l border-arc-border-1 bg-[#07070A]/85 backdrop-blur-xl">
          {/* Header with collapse button */}
          <div className="flex h-12 items-center justify-between border-b border-arc-border-1 px-3 shrink-0">
            <span className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">Conversation</span>
            <button
              onClick={() => setShowInput(false)}
              className="rounded p-1 text-arc-text-3 hover:bg-arc-bg-3 hover:text-arc-text-1"
              aria-label="Collapse conversation panel"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 18l6-6-6-6" /></svg>
            </button>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {messages.length === 0 && !isStreaming && (
              <div className="flex items-center justify-center h-full">
                <p className="text-sm text-arc-text-3">Start a conversation...</p>
              </div>
            )}

            {messages.map((msg) => (
              <MessageBubble key={msg.id} message={msg} />
            ))}

            {/* Streaming bubble */}
            {isStreaming && (
              <div className="flex justify-start">
                <div className="max-w-full rounded-2xl bg-[#0d0f14] border border-[#1a2030]/50 px-4 py-3 text-arc-text-1">
                  {currentStream ? (
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">
                      {currentStream}
                      <span className="inline-block h-4 w-0.5 animate-pulse bg-cyan-400 ml-0.5" />
                    </p>
                  ) : (
                    <div className="flex items-center gap-1.5 py-1">
                      <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-400 [animation-delay:0ms]" />
                      <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-400 [animation-delay:150ms]" />
                      <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-400 [animation-delay:300ms]" />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
