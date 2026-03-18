'use client';

import { useState } from 'react';
import { useCortexRail } from './useCortexRail';
import { CortexAvatar } from './CortexAvatar';
import { CortexChat } from './CortexChat';
import { CortexInsightFeed } from './CortexInsightFeed';
import { CortexQuickActions } from './CortexQuickActions';

type Tab = 'chat' | 'insights' | 'actions';

export function CortexExpandedPanel() {
  const { setMode, unreadCount, scope } = useCortexRail();
  const [tab, setTab] = useState<Tab>('chat');
  const displayName = scope?.name ?? 'Cortex';

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'chat', label: 'Chat' },
    { id: 'insights', label: 'Insights', badge: unreadCount },
    { id: 'actions', label: 'Actions' },
  ];

  return (
    <div
      className="fixed top-0 right-0 bottom-0 z-30 hidden lg:flex flex-col border-l border-arc-border-1 bg-arc-bg-1/95 backdrop-blur-xl"
      style={{ width: 'var(--arc-rail-width)' }}
    >
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between h-[var(--arc-topbar-height)] px-4 border-b border-arc-border-1">
        <div className="flex items-center gap-2">
          <CortexAvatar size={24} />
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-arc-text-1 font-display leading-tight">{displayName}</span>
            {scope?.subtitle && <span className="text-[0.5625rem] text-arc-text-3 leading-tight">{scope.subtitle}</span>}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setMode('collapsed')}
            className="p-1.5 rounded-md text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
            aria-label="Collapse to strip"
            title="Collapse (⌘⇧K)"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7" />
            </svg>
          </button>
          <button
            onClick={() => setMode('hidden')}
            className="p-1.5 rounded-md text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
            aria-label="Hide Cortex rail"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      {/* Tab bar */}
      <div className="shrink-0 flex border-b border-arc-border-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 py-2 text-xs font-medium uppercase tracking-wider transition-colors relative ${
              tab === t.id
                ? 'text-arc-gold-1'
                : 'text-arc-text-3 hover:text-arc-text-2'
            }`}
          >
            {t.label}
            {(t.badge ?? 0) > 0 && (
              <span className="ml-1 inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-arc-gold-1 text-arc-black text-[10px] font-bold">
                {t.badge! > 9 ? '9+' : t.badge}
              </span>
            )}
            {tab === t.id && (
              <span className="absolute bottom-0 left-2 right-2 h-0.5 bg-arc-gold-1 rounded-full" />
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="flex-1 min-h-0 flex flex-col">
        {tab === 'chat' && <CortexChat />}
        {tab === 'insights' && <CortexInsightFeed />}
        {tab === 'actions' && <CortexQuickActions />}
      </div>
    </div>
  );
}
