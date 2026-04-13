'use client';

import { useEffect, useRef, useState } from 'react';
import { useCortexChat } from '../hooks/useCortexChat';
import { SessionSidebar } from './SessionSidebar';
import { MessageBubble } from './MessageBubble';
import { ChatInput } from './ChatInput';
import CortexBrainViz from './CortexBrainViz';
import { useEventStream } from '../../shared/hooks/useEventStream';
import { useDaylightMode } from '../../shared/hooks/useDaylightMode';

export function ChatView() {
  const portalCanvasRef = useRef<HTMLCanvasElement>(null);
  const [showInput, setShowInput] = useState(false);
  const [panelHeight, setPanelHeight] = useState(40); // percentage of viewport
  const draggingPanelRef = useRef(false);
  const dragStartYRef = useRef(0);
  const dragStartHRef = useRef(40);
  const containerRef = useRef<HTMLDivElement>(null);
  const conversationCollapsed = !showInput;
  const inputIdleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const {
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
  } = useCortexChat();

  const scrollRef = useRef<HTMLDivElement>(null);
  const eventStream = useEventStream();
  const { daylight } = useDaylightMode();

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

  const onHeaderPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    draggingPanelRef.current = true;
    dragStartYRef.current = e.clientY;
    dragStartHRef.current = panelHeight;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onHeaderPointerMove = (e: React.PointerEvent) => {
    if (!draggingPanelRef.current || !containerRef.current) return;
    const containerH = containerRef.current.getBoundingClientRect().height;
    const deltaY = dragStartYRef.current - e.clientY; // dragging up = positive
    const deltaPct = (deltaY / containerH) * 100;
    const newH = Math.min(90, Math.max(20, dragStartHRef.current + deltaPct));
    setPanelHeight(newH);
  };

  const onHeaderPointerUp = (e: React.PointerEvent) => {
    draggingPanelRef.current = false;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  };

  return (
    <div ref={containerRef} className="relative flex h-full overflow-hidden">
      {/* ── Full-bleed background — starfield + matrix + brain + ring ── */}
      <div className="absolute inset-0 z-0" onDoubleClick={toggleInput}>
        <CortexBrainViz
          active={isStreaming}
          streamText={currentStream}
          showCube
          eventStream={eventStream}
          chatBarVisible={showInput}
          portalCanvasRef={portalCanvasRef}
          daylight={daylight}
        />
      </div>

      {/* Portal overlay — renders above sidebar/rail so nodes are never clipped */}
      <canvas
        ref={portalCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{ zIndex: 20 }}
      />

      <SessionSidebar
        sessions={sessions}
        activeSessionId={sessionId}
        onSelect={loadSession}
        onNewChat={newChat}
        onDelete={deleteSession}
      />

      {/* ── Center column — double-click to toggle chat ──── */}
      {/* Center spacer — pointer-events pass through to brain canvas below */}
      <div className="flex-1 min-w-0" />

      {/* ── Chat with Cortex + Input — bottom-right panel, appear/hide together ──── */}
      <div
        className="absolute bottom-0 right-0 w-[380px] flex flex-col overflow-hidden border-l border-t border-arc-border-1/50 bg-[#0E0F14]/15 backdrop-blur-md z-30 rounded-tl-xl transition-all duration-500 ease-in-out"
        style={{
          height: `${panelHeight}%`,
          opacity: showInput ? 1 : 0,
          transform: showInput ? 'translateY(0)' : 'translateY(100%)',
          pointerEvents: showInput ? 'auto' : 'none',
        }}
      >
        {/* Header — drag to resize */}
        <div
          className="flex h-10 items-center justify-between border-b border-arc-border-1/30 px-3 shrink-0 select-none"
          style={{ cursor: 'ns-resize' }}
          onPointerDown={onHeaderPointerDown}
          onPointerMove={onHeaderPointerMove}
          onPointerUp={onHeaderPointerUp}
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-1 pointer-events-none">Chat with Cortex</span>
          <button
            onClick={() => setShowInput(false)}
            className="rounded p-1 text-arc-text-3 hover:bg-arc-bg-3 hover:text-arc-text-1"
            aria-label="Close conversation"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {messages.length === 0 && !isStreaming && (
            <div className="flex items-center justify-center h-full">
              <p className="text-sm text-arc-text-3">Start a conversation...</p>
            </div>
          )}

          {messages.map((msg) => (
            <MessageBubble
              key={msg.id}
              message={msg}
              onConfirmAction={confirmAction}
              onCancelAction={cancelAction}
            />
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

        {/* Input — pinned to bottom of panel */}
        <div className="shrink-0 border-t border-arc-border-1/30 p-2">
          <ChatInput onSend={(msg) => { sendMessage(msg); revealInput(); }} disabled={isStreaming} />
        </div>
      </div>

      {/* Reopen tab — visible only when chat panel is hidden */}
      <button
        onClick={toggleInput}
        className="absolute bottom-0 right-0 z-30 flex items-center gap-2 px-3 py-2 rounded-tl-lg border-l border-t border-arc-border-1/50 bg-[#0E0F14]/80 backdrop-blur-md text-arc-text-1 hover:text-white hover:bg-[#0E0F14] transition-all duration-300"
        style={{
          opacity: showInput ? 0 : 1,
          pointerEvents: showInput ? 'none' : 'auto',
          transform: showInput ? 'translateY(100%)' : 'translateY(0)',
        }}
        title="Open conversation"
      >
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
          <path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/>
        </svg>
        <span className="text-[10px] font-semibold uppercase tracking-wider">Chat with Cortex</span>
      </button>
    </div>
  );
}
