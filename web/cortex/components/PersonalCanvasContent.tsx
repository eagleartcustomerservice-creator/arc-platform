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
  const [draft, setDraft]       = useState('');
  const [isReasoning, setIsReasoning] = useState(false);

  // Latest synthesis for the current session
  const synthesis = sessionId
    ? (inbox.filter((i) => i.session_id === sessionId).at(-1) ?? null)
    : null;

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
    <div className="flex flex-col h-full">
      {/* Card area */}
      <div className="flex-1 overflow-y-auto p-4">
        {/* Synthesis card — above input grid */}
        {synthesis && <SynthesisCard item={synthesis} />}

        {/* Input cards grid */}
        {cards.length === 0 && !synthesis ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-arc-text-3 text-sm">No cards yet — type a thought below</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {cards.map((card) => (
              <CardItem key={card.id} card={card} />
            ))}
          </div>
        )}
      </div>

      {/* Dictation strip */}
      <div className="shrink-0 border-t border-white/10 p-4 flex items-start gap-3">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a thought — Enter to add, Shift+Enter for new line"
          rows={2}
          className="flex-1 resize-none rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[13px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-cyan-500/40 transition-colors"
        />
        <div className="flex flex-col gap-2 shrink-0">
          <button
            onClick={handleReason}
            disabled={!sessionId || isReasoning}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12px] text-arc-text-2 hover:text-arc-text-1 hover:bg-white/10 transition-colors disabled:opacity-40"
          >
            {isReasoning ? 'Thinking…' : 'Reason'}
            {!isReasoning && cards.length > 0 && (
              <span className="rounded-full bg-arc-gold-1/20 px-1.5 text-[9px] text-arc-gold-1 tabular-nums">
                {cards.length}
              </span>
            )}
          </button>
          <button
            onClick={newSession}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] text-arc-text-3 hover:text-arc-text-2 hover:bg-white/10 transition-colors"
          >
            New Session
          </button>
        </div>
      </div>
    </div>
  );
}
