'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePersonalAI } from '@/lib/personalAI/usePersonalAI';
import type { CanvasItem, CardState, PyramidCard } from '@/lib/personalAI/usePersonalAI';

// ── Tier-state border colours ──────────────────────────────────────────────
const STATE_BORDER: Record<CardState, string> = {
  RAW:          'border-white/20',
  SORTED:       'border-blue-500',
  VERIFIED:     'border-green-500',
  QUARANTINED:  'border-amber-500',
  LINKED:       'border-teal-500',
  ASSEMBLED:    'border-yellow-400',
  INTERACTIVE:  'border-purple-500',
};

// ── Input card (editable, deletable) ──────────────────────────────────────
function CardItem({ card }: { card: PyramidCard }) {
  const { deleteCard, updateCard }  = usePersonalAI();
  const [editing, setEditing]       = useState(false);
  const [draft, setDraft]           = useState(card.text);
  const textareaRef                 = useRef<HTMLTextAreaElement>(null);
  const savedByKeyRef               = useRef(false);
  const border                      = STATE_BORDER[card.card_state] ?? 'border-white/20';

  useEffect(() => {
    if (editing) textareaRef.current?.focus();
  }, [editing]);

  // Sync draft from card.text when external update arrives and we're not editing
  useEffect(() => {
    if (!editing) setDraft(card.text);
  }, [card.text, editing]);

  const save = (currentDraft: string) => {
    updateCard(card.id, currentDraft);
    setEditing(false);
  };

  const handleBlur = (e: React.FocusEvent<HTMLTextAreaElement>) => {
    if (savedByKeyRef.current) {
      savedByKeyRef.current = false;
      return;
    }
    save(e.currentTarget.value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      savedByKeyRef.current = true;
      save(draft);
    }
    if (e.key === 'Escape') {
      savedByKeyRef.current = true;
      setDraft(card.text);
      setEditing(false);
    }
  };

  return (
    <div className={`group relative rounded-lg border ${border} bg-white/5 p-3`}>
      {/* Delete button — visible on hover */}
      <button
        onClick={() => deleteCard(card.id)}
        aria-label="Delete card"
        className="absolute right-2 top-2 hidden rounded text-arc-text-3 hover:text-red-400 transition-colors group-hover:block text-[11px] leading-none"
      >
        ×
      </button>

      {editing ? (
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          rows={3}
          className="w-full resize-none bg-transparent text-[12px] text-arc-text-1 focus:outline-none leading-relaxed"
        />
      ) : (
        <p
          onClick={() => setEditing(true)}
          className="cursor-text text-[12px] text-arc-text-1 leading-relaxed pr-4"
        >
          {card.text}
        </p>
      )}

      <div className="mt-2 flex items-center gap-2">
        <span className="text-[9px] uppercase tracking-widest text-arc-text-3">{card.domain}</span>
        <span className="text-[9px] uppercase tracking-widest text-arc-text-3">{card.card_state}</span>
        <span className="ml-auto text-[9px] text-arc-text-3 tabular-nums">
          {Math.round(card.confidence * 100)}%
        </span>
      </div>
    </div>
  );
}

// ── Synthesis card (ASSEMBLED output from reason()) ────────────────────────
function SynthesisCard({ item }: { item: CanvasItem }) {
  const { commitToStoryboard }    = usePersonalAI();
  const [committed, setCommitted] = useState(false);
  const timerRef                  = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  const handleCommit = () => {
    commitToStoryboard(item.output_id);
    setCommitted(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCommitted(false), 1500);
  };

  return (
    <div className="mb-4 rounded-xl border border-arc-gold-1/60 bg-arc-gold-dim p-4">
      {/* Header */}
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[9px] font-semibold uppercase tracking-widest text-arc-gold-1">
          Assembled
        </span>
        {item.source_domains.map((d) => (
          <span key={d} className="text-[9px] uppercase tracking-widest text-arc-text-3">{d}</span>
        ))}
      </div>

      {/* Summary */}
      <p className="mb-1 text-[13px] font-semibold text-arc-text-1 leading-snug">{item.summary}</p>

      {/* Formalized */}
      <p className="text-[12px] text-arc-text-2 leading-relaxed">{item.formalized}</p>

      {/* Action */}
      <div className="mt-3 flex justify-end">
        <button
          onClick={handleCommit}
          className="text-[11px] text-arc-gold-1 hover:text-arc-gold-2 transition-colors"
        >
          {committed ? 'Committed ✓' : '→ Storyboard'}
        </button>
      </div>
    </div>
  );
}

// ── Main canvas content ────────────────────────────────────────────────────
export function PersonalCanvasContent() {
  const { cards, inbox, sessionId, reason, newSession, ingest } = usePersonalAI();
  const [draft, setDraft]             = useState('');
  const [isReasoning, setIsReasoning] = useState(false);
  const [showInput, setShowInput]     = useState(false);
  const textareaRef                   = useRef<HTMLTextAreaElement>(null);

  // Latest synthesis for the current session
  const synthesis = sessionId
    ? (inbox.filter((i) => i.session_id === sessionId).at(-1) ?? null)
    : null;

  // Focus textarea when panel opens
  useEffect(() => {
    if (showInput) textareaRef.current?.focus();
  }, [showInput]);

  const submitThought = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setDraft('');
    await ingest(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitThought(draft);
    }
    if (e.key === 'Escape') {
      setShowInput(false);
    }
  };

  const handleReason = async () => {
    setIsReasoning(true);
    try {
      await reason();
    } finally {
      setIsReasoning(false);
    }
  };

  return (
    <div className="relative h-full overflow-hidden">
      {/* Card area — full height, padded at bottom so cards aren't hidden under the tab */}
      <div className="h-full overflow-y-auto p-4 pb-14">
        {/* Synthesis card — above input grid */}
        {synthesis && <SynthesisCard item={synthesis} />}

        {/* Input cards grid */}
        {cards.length === 0 && !synthesis ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-arc-text-3 text-sm">No cards yet — open the input below to capture a thought</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {cards.map((card) => (
              <CardItem key={card.id} card={card} />
            ))}
          </div>
        )}
      </div>

      {/* Collapsed tab — visible when panel is closed */}
      <button
        onClick={() => setShowInput(true)}
        className="absolute bottom-0 left-1/2 -translate-x-1/2 flex items-center gap-2 px-5 py-2 rounded-t-lg border-t border-l border-r border-white/10 bg-[#0E0F14]/90 backdrop-blur-md text-arc-text-2 hover:text-arc-text-1 transition-all duration-300"
        style={{
          opacity: showInput ? 0 : 1,
          pointerEvents: showInput ? 'none' : 'auto',
          transform: showInput ? 'translateX(-50%) translateY(100%)' : 'translateX(-50%) translateY(0)',
        }}
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/>
        </svg>
        <span className="text-[10px] font-semibold uppercase tracking-wider">Capture</span>
        {cards.length > 0 && (
          <span className="rounded-full bg-arc-gold-1/20 px-1.5 text-[9px] text-arc-gold-1 tabular-nums">{cards.length}</span>
        )}
      </button>

      {/* Expanded input panel — slides up from bottom */}
      <div
        className="absolute bottom-0 left-1/2 -translate-x-1/2 w-full max-w-2xl rounded-t-xl border-t border-l border-r border-white/10 bg-[#0E0F14]/95 backdrop-blur-md transition-all duration-300"
        style={{
          transform: showInput ? 'translateX(-50%) translateY(0)' : 'translateX(-50%) translateY(100%)',
          opacity: showInput ? 1 : 0,
          pointerEvents: showInput ? 'auto' : 'none',
        }}
      >
        {/* Panel header */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-white/10">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-2">Capture a thought</span>
          <div className="flex items-center gap-2">
            <button
              onClick={handleReason}
              disabled={!sessionId || isReasoning}
              className="flex items-center gap-1.5 rounded border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-arc-text-2 hover:text-arc-text-1 hover:bg-white/10 transition-colors disabled:opacity-40"
            >
              {isReasoning ? 'Thinking…' : 'Reason'}
              {!isReasoning && cards.length > 0 && (
                <span className="rounded-full bg-arc-gold-1/20 px-1 text-[9px] text-arc-gold-1 tabular-nums">{cards.length}</span>
              )}
            </button>
            <button
              onClick={newSession}
              className="rounded border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-arc-text-3 hover:text-arc-text-2 hover:bg-white/10 transition-colors"
            >
              New Session
            </button>
            <button
              onClick={() => setShowInput(false)}
              className="ml-1 rounded p-1 text-arc-text-3 hover:text-arc-text-1 transition-colors"
              aria-label="Close input"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
        </div>

        {/* Textarea */}
        <div className="p-3">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a thought — Enter to add, Shift+Enter for new line, Esc to close"
            rows={3}
            className="w-full resize-none bg-transparent text-[13px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none leading-relaxed"
          />
        </div>
      </div>
    </div>
  );
}
