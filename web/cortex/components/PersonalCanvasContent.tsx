'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePersonalAI, type PyramidCard } from '@/lib/personalAI/usePersonalAI';

const STATE_BORDER: Record<string, string> = {
  RAW:          'border-white/20',
  SORTED:       'border-blue-500',
  VERIFIED:     'border-green-500',
  QUARANTINED:  'border-amber-500',
  LINKED:       'border-teal-500',
  ASSEMBLED:    'border-yellow-400',
  INTERACTIVE:  'border-purple-500',
};

const CardItem = React.memo(function CardItem({ card }: { card: PyramidCard }) {
  const border = STATE_BORDER[card.card_state] ?? 'border-white/20';
  return (
    <div className={`rounded-lg border ${border} bg-white/5 p-3`}>
      <p className="text-[12px] text-arc-text-1 leading-relaxed">{card.text}</p>
      <div className="mt-2 flex items-center gap-2">
        <span className="text-[9px] uppercase tracking-widest text-arc-text-3">{card.domain}</span>
        <span className="text-[9px] uppercase tracking-widest text-arc-text-3">{card.card_state}</span>
        <span className="ml-auto text-[9px] text-arc-text-3 tabular-nums">
          {Math.round(card.confidence * 100)}%
        </span>
      </div>
    </div>
  );
});

export function PersonalCanvasContent() {
  const { cards, ingest, reason, sessionId } = usePersonalAI();
  const [draft, setDraft]         = useState('');
  const debounceRef               = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cleanup pending debounce on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleCapture = (value: string) => {
    setDraft(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = null;
    if (!value.trim()) return;
    const captured = value;
    debounceRef.current = setTimeout(async () => {
      await ingest(captured);
      setDraft('');
    }, 1500);
  };

  return (
    <div className="flex flex-col h-full">
      {/* Card grid */}
      <div className="flex-1 overflow-y-auto p-4">
        {cards.length === 0 ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-arc-text-3 text-sm">No cards yet — type something below</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
          onChange={(e) => handleCapture(e.target.value)}
          placeholder="Capture a thought — auto-submits after 1.5 s of silence"
          rows={2}
          className="flex-1 resize-none rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[13px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-cyan-500/40 transition-colors"
        />
        <button
          onClick={reason}
          disabled={!sessionId}
          className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12px] text-arc-text-2 hover:text-arc-text-1 hover:bg-white/10 transition-colors shrink-0 disabled:opacity-40"
        >
          Reason
          {cards.length > 0 && (
            <span className="rounded-full bg-arc-gold-1/20 px-1.5 text-[9px] text-arc-gold-1 tabular-nums">
              {cards.length}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
