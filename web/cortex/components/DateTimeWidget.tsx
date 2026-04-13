'use client';

import { useEffect, useRef, useState } from 'react';
import { usePersonalAI } from '@/lib/personalAI/usePersonalAI';
import { PersonalAIPopup } from './PersonalAIPopup';

export function DateTimeWidget() {
  const { health } = usePersonalAI();
  const [now, setNow]   = useState(() => new Date());
  const [open, setOpen] = useState(false);
  const containerRef    = useRef<HTMLDivElement>(null);

  // Live clock — 1 s tick
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // Outside-click + Escape close
  useEffect(() => {
    if (!open) return;
    const onMouse = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onMouse);
    document.addEventListener('keydown',   onKey);
    return () => {
      document.removeEventListener('mousedown', onMouse);
      document.removeEventListener('keydown',   onKey);
    };
  }, [open]);

  const h    = now.getHours() % 12 || 12;
  const m    = String(now.getMinutes()).padStart(2, '0');
  const s    = String(now.getSeconds()).padStart(2, '0');
  const ampm = now.getHours() >= 12 ? 'PM' : 'AM';
  const mon  = now.toLocaleString('en-US', { month: 'short' });
  const day  = now.getDate();

  return (
    <div ref={containerRef} className="relative flex justify-center">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={[
          'flex items-center gap-2 rounded-full border border-white/10 bg-white/5',
          'px-3 py-1 font-mono text-[12px] tabular-nums text-arc-text-1',
          'hover:bg-white/10 transition-colors',
          open ? 'ring-1 ring-cyan-500/40' : '',
        ].filter(Boolean).join(' ')}
      >
        <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${health?.mode && health.mode !== 'offline' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
        <span className="tracking-widest" suppressHydrationWarning>{h}:{m}:{s} {ampm}</span>
        <span className="text-arc-text-3" suppressHydrationWarning>{mon} {day}</span>
        <span className="text-arc-text-3 text-[10px]">{open ? '▴' : '▾'}</span>
      </button>

      {open && <PersonalAIPopup onClose={() => setOpen(false)} />}
    </div>
  );
}
