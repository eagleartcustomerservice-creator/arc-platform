'use client';

import { useEffect, useState } from 'react';
import { usePersonalAI } from '@/lib/personalAI/usePersonalAI';
import { PersonalCanvasContent } from './PersonalCanvasContent';
import { StoryboardContent } from './StoryboardContent';
import { CalendarContent } from './CalendarContent';
import { RoutineContent } from './RoutineContent';
import { FinanceContent } from './FinanceContent';
import { ContactsContent } from './ContactsContent';
import { EmailContent } from './EmailContent';
import { PersonalAISidebar } from './PersonalAISidebar';
import { NotesContent } from './NotesContent';

type Tab = 'canvas' | 'calendar' | 'storyboard' | 'finance' | 'routine' | 'notes' | 'contacts' | 'email';

const TABS: { id: Tab; label: string; warn?: boolean }[] = [
  { id: 'canvas',     label: 'Canvas'     },
  { id: 'storyboard', label: 'Storyboard' },
  { id: 'calendar',   label: 'Calendar'   },
  { id: 'routine',    label: 'Routine'    },
  { id: 'notes',        label: 'Notes'      },
  { id: 'finance',    label: 'Finance' },
  { id: 'contacts',   label: 'Contacts' },
  { id: 'email',      label: 'Email'    },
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
  const [sidebarOpen, setSidebarOpen] = useState(true);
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
      {/* Unified header + tab bar — single row */}
      <div className="flex items-center border-b border-white/10 px-4 shrink-0 h-10 gap-4">
        {/* Left: identity */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[12px] font-semibold text-arc-text-1 tracking-wide">
            Cortex Personal Assistant
          </span>
          {sessionId && (
            <span className="font-mono text-[10px] text-arc-text-3">
              {sessionId.slice(0, 8)}
            </span>
          )}
          <div className="flex items-center gap-1">
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${health?.online ? 'bg-emerald-400' : 'bg-amber-400'}`}
            />
            <span className="text-[9px] uppercase tracking-widest text-arc-text-3">
              {health?.mode}
            </span>
          </div>
        </div>

        {/* Center: tabs */}
        <div className="flex items-center flex-1 h-full">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={[
                'px-3 h-full text-[11px] font-medium border-b-2 transition-colors',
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

        {/* Right: actions */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            onClick={() => setSidebarOpen((o) => !o)}
            className="text-[10px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            {sidebarOpen ? '✦ Hide AI' : '✦ AI'}
          </button>
          <button
            onClick={() => window.open(canvasUrl, '_blank', 'noopener,noreferrer')}
            className="text-[10px] text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            ⛶
          </button>
          <button
            onClick={closeCanvas}
            className="text-[12px] text-arc-text-3 hover:text-arc-text-1 transition-colors leading-none"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Tab content */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div className="flex-1 min-h-0 overflow-hidden px-4 pt-4">
          {activeTab === 'canvas'     && <PersonalCanvasContent />}
          {activeTab === 'calendar'   && <CalendarContent />}
          {activeTab === 'storyboard' && <StoryboardContent entries={storyboard} />}
          {activeTab === 'finance'    && <FinanceContent />}
          {activeTab === 'routine'    && <RoutineContent />}
          {activeTab === 'notes'      && <NotesContent />}
          {activeTab === 'contacts'   && <ContactsContent />}
          {activeTab === 'email'      && <EmailContent />}
        </div>
        {sidebarOpen && <PersonalAISidebar activeTab={activeTab} />}
      </div>
    </div>
  );
}
