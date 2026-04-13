'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { usePersonalAI } from '@/lib/personalAI/usePersonalAI';
import type { CanvasItem, CardState, PyramidCard } from '@/lib/personalAI/usePersonalAI';

// ── Layout constants ───────────────────────────────────────────────────────
const CARD_W     = 220;   // input card width (px)
const CARD_H_EST = 120;   // estimated height for initial grid layout
const SYNTH_W    = 360;   // synthesis card width
const GAP        = 16;
const PAD        = 20;

type Pos = { x: number; y: number };

// ── Tier-state border colours ──────────────────────────────────────────────
const STATE_BORDER: Record<CardState, string> = {
  RAW:         'border-white/20',
  SORTED:      'border-blue-500',
  VERIFIED:    'border-green-500',
  QUARANTINED: 'border-amber-500',
  LINKED:      'border-teal-500',
  ASSEMBLED:   'border-yellow-400',
  INTERACTIVE: 'border-purple-500',
};

// ── Reusable drag hook ─────────────────────────────────────────────────────
function useDrag(pos: Pos, onMove: (p: Pos) => void) {
  const ref = useRef({
    active: false, sx: 0, sy: 0, px: 0, py: 0, moved: false,
  });

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, textarea, input')) return;
    ref.current = { active: true, sx: e.clientX, sy: e.clientY, px: pos.x, py: pos.y, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.stopPropagation();
  }, [pos.x, pos.y]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!ref.current.active) return;
    const dx = e.clientX - ref.current.sx;
    const dy = e.clientY - ref.current.sy;
    if (!ref.current.moved && Math.hypot(dx, dy) < 5) return;
    ref.current.moved = true;
    onMove({ x: ref.current.px + dx, y: ref.current.py + dy });
  }, [onMove]);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    ref.current.active = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
  }, []);

  return { onPointerDown, onPointerMove, onPointerUp, dragRef: ref };
}

// ── Input card (draggable, editable, deletable) ────────────────────────────
function CardItem({
  card, pos, onMove,
}: {
  card: PyramidCard; pos: Pos; onMove: (p: Pos) => void;
}) {
  const { deleteCard, updateCard }  = usePersonalAI();
  const [editing, setEditing]       = useState(false);
  const [draft, setDraft]           = useState(card.text);
  const textareaRef                 = useRef<HTMLTextAreaElement>(null);
  const savedByKeyRef               = useRef(false);
  const border                      = STATE_BORDER[card.card_state] ?? 'border-white/20';
  const { onPointerDown, onPointerMove, onPointerUp, dragRef } = useDrag(pos, onMove);

  useEffect(() => { if (editing) textareaRef.current?.focus(); }, [editing]);
  useEffect(() => { if (!editing) setDraft(card.text); }, [card.text, editing]);

  const save = (text: string) => { updateCard(card.id, text); setEditing(false); };

  const handleBlur = (e: React.FocusEvent<HTMLTextAreaElement>) => {
    if (savedByKeyRef.current) { savedByKeyRef.current = false; return; }
    save(e.currentTarget.value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault(); savedByKeyRef.current = true; save(draft);
    }
    if (e.key === 'Escape') {
      savedByKeyRef.current = true; setDraft(card.text); setEditing(false);
    }
  };

  return (
    <div
      className={`group absolute rounded-lg border ${border} bg-[#0E0F14] p-3 select-none cursor-grab active:cursor-grabbing hover:z-10`}
      style={{ left: pos.x, top: pos.y, width: CARD_W }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <button
        onClick={() => deleteCard(card.id)}
        aria-label="Delete card"
        className="absolute right-2 top-2 hidden rounded text-arc-text-3 hover:text-red-400 transition-colors group-hover:block text-[11px] leading-none"
      >×</button>

      {editing ? (
        <textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          rows={3}
          className="w-full resize-none bg-transparent text-[12px] text-arc-text-1 focus:outline-none leading-relaxed cursor-text"
        />
      ) : (
        <p
          onClick={() => { if (!dragRef.current.moved) setEditing(true); }}
          className="cursor-text text-[12px] text-arc-text-1 leading-relaxed pr-4 min-h-[2.5rem]"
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

// ── Synthesis card (draggable, ASSEMBLED output from reason()) ─────────────
function SynthesisCard({
  item, pos, onMove,
}: {
  item: CanvasItem; pos: Pos; onMove: (p: Pos) => void;
}) {
  const { commitToStoryboard }    = usePersonalAI();
  const [committed, setCommitted] = useState(false);
  const timerRef                  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { onPointerDown, onPointerMove, onPointerUp } = useDrag(pos, onMove);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const handleCommit = () => {
    commitToStoryboard(item.output_id);
    setCommitted(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCommitted(false), 1500);
  };

  return (
    <div
      className="absolute rounded-xl border border-arc-gold-1/60 bg-arc-gold-dim p-4 select-none cursor-grab active:cursor-grabbing hover:z-10"
      style={{ left: pos.x, top: pos.y, width: SYNTH_W }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[9px] font-semibold uppercase tracking-widest text-arc-gold-1">Assembled</span>
        {item.source_domains.map((d) => (
          <span key={d} className="text-[9px] uppercase tracking-widest text-arc-text-3">{d}</span>
        ))}
      </div>
      <p className="mb-1 text-[13px] font-semibold text-arc-text-1 leading-snug">{item.summary}</p>
      <p className="text-[12px] text-arc-text-2 leading-relaxed">{item.formalized}</p>
      <div className="mt-3 flex justify-end">
        <button onClick={handleCommit} className="text-[11px] text-arc-gold-1 hover:text-arc-gold-2 transition-colors">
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
  const [positions, setPositions]     = useState<Record<string, Pos>>({});
  const textareaRef                   = useRef<HTMLTextAreaElement>(null);
  const canvasRef                     = useRef<HTMLDivElement>(null);

  const synthesis = sessionId
    ? (inbox.filter((i) => i.session_id === sessionId).at(-1) ?? null)
    : null;

  // Clear all positions on new session
  useEffect(() => { setPositions({}); }, [sessionId]);

  // Auto-position new input cards; prune deleted ones
  useEffect(() => {
    setPositions(prev => {
      const next = { ...prev };
      let changed = false;
      const currentIds = new Set(cards.map(c => c.id));

      // Remove stale card positions (exclude 'synthesis' key)
      for (const id of Object.keys(next)) {
        if (id === 'synthesis') continue;
        if (!currentIds.has(id)) { delete next[id]; changed = true; }
      }

      // Assign initial positions to new cards in a tidy grid
      const w = canvasRef.current?.clientWidth ?? 900;
      const cols = Math.max(1, Math.floor((w - PAD * 2 + GAP) / (CARD_W + GAP)));
      cards.forEach((card, idx) => {
        if (!next[card.id]) {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          next[card.id] = { x: PAD + col * (CARD_W + GAP), y: PAD + row * (CARD_H_EST + GAP) };
          changed = true;
        }
      });

      return changed ? next : prev;
    });
  }, [cards]);

  // Position synthesis card on first appearance (top-left, clear on new session handles reset)
  useEffect(() => {
    if (!synthesis) return;
    setPositions(prev => {
      if (prev['synthesis']) return prev;
      return { ...prev, synthesis: { x: PAD, y: PAD } };
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [synthesis?.output_id]);

  // Focus textarea when panel opens
  useEffect(() => { if (showInput) textareaRef.current?.focus(); }, [showInput]);

  const moveCard = useCallback((id: string) => (p: Pos) => {
    setPositions(prev => ({ ...prev, [id]: p }));
  }, []);

  const submitThought = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setDraft('');
    await ingest(trimmed);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitThought(draft); }
    if (e.key === 'Escape') { setShowInput(false); }
  };

  const handleReason = async () => {
    setIsReasoning(true);
    try { await reason(); }
    finally { setIsReasoning(false); }
  };

  const isEmpty = cards.length === 0 && !synthesis;

  return (
    <div className="relative h-full overflow-hidden">
      {/* Freeform canvas */}
      <div ref={canvasRef} className="absolute inset-0">
        {isEmpty && (
          <div className="flex items-center justify-center h-full pointer-events-none">
            <p className="text-arc-text-3 text-sm">No cards yet — open the input below to capture a thought</p>
          </div>
        )}

        {synthesis && positions['synthesis'] && (
          <SynthesisCard
            item={synthesis}
            pos={positions['synthesis']}
            onMove={moveCard('synthesis')}
          />
        )}

        {cards.map(card => {
          const pos = positions[card.id];
          if (!pos) return null;
          return <CardItem key={card.id} card={card} pos={pos} onMove={moveCard(card.id)} />;
        })}
      </div>

      {/* Collapsed capture tab */}
      <button
        onClick={() => setShowInput(true)}
        className="absolute bottom-0 left-0 right-0 mx-auto flex w-fit items-center gap-2 px-5 py-2 rounded-t-lg border-t border-l border-r border-white/10 bg-[#0E0F14]/90 backdrop-blur-md text-arc-text-2 hover:text-arc-text-1 transition-all duration-300"
        style={{
          opacity: showInput ? 0 : 1,
          pointerEvents: showInput ? 'none' : 'auto',
          transform: showInput ? 'translateY(100%)' : 'translateY(0)',
        }}
      >
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path d="M12 20h9M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/>
        </svg>
        <span className="text-[10px] font-semibold uppercase tracking-wider">Capture</span>
        {cards.length > 0 && (
          <span className="rounded-full bg-arc-gold-1/20 px-1.5 text-[9px] text-arc-gold-1 tabular-nums">
            {cards.length}
          </span>
        )}
      </button>

      {/* Expanded input panel */}
      <div
        className="absolute bottom-0 left-0 right-0 mx-auto w-full max-w-2xl rounded-t-xl border-t border-l border-r border-white/10 bg-[#0E0F14]/95 backdrop-blur-md transition-all duration-300"
        style={{
          transform: showInput ? 'translateY(0)' : 'translateY(100%)',
          opacity: showInput ? 1 : 0,
          pointerEvents: showInput ? 'auto' : 'none',
        }}
      >
        <div className="flex items-center justify-between px-4 py-2 border-b border-white/10">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-2">
            Capture a thought
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={handleReason}
              disabled={!sessionId || isReasoning}
              className="flex items-center gap-1.5 rounded border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-arc-text-2 hover:text-arc-text-1 hover:bg-white/10 transition-colors disabled:opacity-40"
            >
              {isReasoning ? 'Thinking…' : 'Reason'}
              {!isReasoning && cards.length > 0 && (
                <span className="rounded-full bg-arc-gold-1/20 px-1 text-[9px] text-arc-gold-1 tabular-nums">
                  {cards.length}
                </span>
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
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6L6 18M6 6l12 12"/>
              </svg>
            </button>
          </div>
        </div>
        <div className="p-3">
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Type a thought — Enter to add, Shift+Enter for new line, Esc to close"
            rows={3}
            className="w-full resize-none bg-transparent text-[13px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none leading-relaxed"
          />
        </div>
      </div>
    </div>
  );
}
