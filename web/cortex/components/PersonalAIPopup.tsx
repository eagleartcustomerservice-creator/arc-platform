'use client';

import { useRef, useState, useEffect } from 'react';
import { usePersonalAI } from '@/lib/personalAI/usePersonalAI';

interface Props { onClose: () => void; }

export function PersonalAIPopup({ onClose }: Props) {
  const {
    sessionId, cards, announcement, health,
    ingest, reason, dismissAnnouncement, openCanvas,
  } = usePersonalAI();

  const [draft, setDraft]   = useState('');
  const debounceRef         = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [now, setNow]       = useState(() => new Date());

  // Cleanup debounce on unmount
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  // Update time every minute
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  const h                   = now.getHours() % 12 || 12;
  const m                   = String(now.getMinutes()).padStart(2, '0');
  const ampm                = now.getHours() >= 12 ? 'PM' : 'AM';
  const verifiedCount       = cards.filter((c) => c.card_state === 'VERIFIED').length;

  const handleCapture = (value: string) => {
    setDraft(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!value.trim()) return;
    const captured = value;
    debounceRef.current = setTimeout(async () => {
      await ingest(captured);
      setDraft('');
    }, 1500);
  };

  const handleOpenCanvas = () => {
    openCanvas();
    onClose();
  };

  const handleReason = async () => { await reason(); };

  return (
    <div
      className="absolute top-full mt-2 z-50 w-[380px] rounded-xl border border-white/10 bg-[#0E0F14]/95 shadow-2xl backdrop-blur-xl overflow-hidden"
      style={{ left: '50%', transform: 'translateX(-50%)' }}
    >
      {/* Header row */}
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <span className="font-mono text-xl tabular-nums text-arc-text-1">{h}:{m} {ampm}</span>
        <div className="flex items-center gap-2 text-[11px] text-arc-text-3">
          <span className="uppercase tracking-widest">{health?.mode}</span>
          {sessionId && (
            <span className="font-mono text-arc-text-2">{sessionId.slice(0, 8)}</span>
          )}
        </div>
      </div>

      {/* Announcement banner */}
      {announcement && (
        <div className="mx-3 mb-2 rounded-lg border border-yellow-500/30 bg-yellow-950/40 px-3 py-2">
          <p className="text-[12px] text-yellow-200/90">{announcement}</p>
          <div className="mt-1.5 flex gap-3">
            <button
              onClick={handleReason}
              className="text-[11px] text-yellow-400 hover:text-yellow-300 transition-colors"
            >
              Reason now
            </button>
            <button
              onClick={dismissAnnouncement}
              className="text-[11px] text-arc-text-3 hover:text-arc-text-2 transition-colors"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Quick capture */}
      <div className="px-3 pb-2">
        <textarea
          value={draft}
          onChange={(e) => handleCapture(e.target.value)}
          placeholder="Capture a thought…"
          rows={2}
          className="w-full resize-none rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-[12px] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-cyan-500/40 transition-colors"
        />
      </div>

      {/* Stats row */}
      <div className="mx-3 mb-3 grid grid-cols-3 gap-2">
        <div className="flex flex-col items-center rounded-lg border border-white/10 bg-white/5 py-2">
          <span className="text-lg font-semibold tabular-nums text-arc-gold-1">{cards.length}</span>
          <span className="text-[9px] uppercase tracking-widest text-arc-text-3">Cards</span>
        </div>
        <div className="flex flex-col items-center rounded-lg border border-white/10 bg-white/5 py-2">
          <span className="text-lg font-semibold tabular-nums text-cyan-400">{verifiedCount}</span>
          <span className="text-[9px] uppercase tracking-widest text-arc-text-3">Verified</span>
        </div>
        <div className="flex flex-col items-center rounded-lg border border-white/10 bg-white/5 py-2">
          <span className={`h-2.5 w-2.5 rounded-full mt-1 mb-0.5 ${health?.mode && health.mode !== 'offline' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          <span className="text-[9px] uppercase tracking-widest text-arc-text-3">
            {health?.mode === 'local' ? 'Local' : health?.mode === 'api' ? 'Live' : 'Offline'}
          </span>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-white/10 px-3 py-2">
        <button
          onClick={handleReason}
          disabled={!sessionId}
          className="text-[11px] text-arc-text-2 hover:text-arc-text-1 disabled:opacity-40 transition-colors"
        >
          Reason ↻
        </button>
        <button
          onClick={handleOpenCanvas}
          className="text-[11px] text-cyan-400 hover:text-cyan-300 transition-colors"
        >
          Open Canvas →
        </button>
      </div>
    </div>
  );
}
