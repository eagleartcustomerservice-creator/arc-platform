'use client';

import { useEffect, useState } from 'react';
import { usePersonalAI } from '@/lib/personalAI/usePersonalAI';
import { PersonalCanvasContent } from './PersonalCanvasContent';
import { StoryboardContent } from './StoryboardContent';

type Tab = 'canvas' | 'calendar' | 'storyboard' | 'finance' | 'routine';

const TABS: { id: Tab; label: string; warn?: boolean }[] = [
  { id: 'canvas',     label: 'Canvas'     },
  { id: 'calendar',   label: 'Calendar'   },
  { id: 'storyboard', label: 'Storyboard' },
  { id: 'finance',    label: 'Finance',   warn: true },
  { id: 'routine',    label: 'Routine',   warn: true },
];

function StubTab({ name }: { name: string }) {
  return (
    <div className="flex flex-col items-center justify-center h-64 border border-white/10 rounded-lg">
      <p className="text-white/40 text-sm">Phase 8 — {name}</p>
    </div>
  );
}

export function PersonalCanvasModal() {
  const { canvasOpen, closeCanvas, sessionId, health, storyboard } = usePersonalAI();
  const [activeTab, setActiveTab] = useState<Tab>('canvas');
  const canvasUrl =
    process.env.NEXT_PUBLIC_CANVAS_URL ?? 'http://localhost:5173';

  useEffect(() => {
    if (!canvasOpen) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') closeCanvas(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [canvasOpen, closeCanvas]);

  if (!canvasOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0E0F14]">
      {/* Modal header bar */}
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-3 shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-[13px] font-semibold text-arc-text-1 tracking-wide">
            Personal Canvas
          </span>
          {sessionId && (
            <span className="font-mono text-[11px] text-arc-text-3">
              {sessionId.slice(0, 8)}
            </span>
          )}
          <div className="flex items-center gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full ${health?.online ? 'bg-emerald-400' : 'bg-amber-400'}`}
            />
            <span className="text-[10px] uppercase tracking-widest text-arc-text-3">
              {health?.mode}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => window.open(canvasUrl, '_blank', 'noopener,noreferrer')}
            className="text-[11px] text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            ⛶ Pop out
          </button>
          <button
            onClick={closeCanvas}
            className="text-[13px] text-arc-text-3 hover:text-arc-text-1 transition-colors leading-none"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex items-center border-b border-white/10 px-5 shrink-0">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={[
              'mr-4 py-2.5 text-[12px] font-medium border-b-2 transition-colors',
              activeTab === tab.id
                ? 'text-arc-gold-1 border-arc-gold-1'
                : 'text-arc-text-3 border-transparent hover:text-arc-text-2',
            ].join(' ')}
          >
            {tab.label}
            {tab.warn && <span className="ml-1 text-amber-500">⚠</span>}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0 overflow-hidden p-4">
        {activeTab === 'canvas'     && <PersonalCanvasContent />}
        {activeTab === 'calendar'   && <StubTab name="Calendar"   />}
        {activeTab === 'storyboard' && <StoryboardContent entries={storyboard} />}
        {activeTab === 'finance'    && <StubTab name="Finance"    />}
        {activeTab === 'routine'    && <StubTab name="Routine"    />}
      </div>
    </div>
  );
}
