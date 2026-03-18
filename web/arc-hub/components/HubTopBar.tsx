'use client';

import useAuth from '@arc/shared/hooks/useAuth';

interface HubTopBarProps {
  onToggleSidebar: () => void;
  onOpenCommandBar: () => void;
  sidebarCollapsed: boolean;
}

export function HubTopBar({ onToggleSidebar, onOpenCommandBar, sidebarCollapsed }: HubTopBarProps) {
  const { actor, logout } = useAuth();

  return (
    <div className="flex items-center justify-between w-full gap-4">
      <div className="flex items-center gap-3">
        <button onClick={onToggleSidebar} className="p-1.5 rounded-[var(--arc-radius-button)] text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1 transition-colors lg:hidden" aria-label="Toggle sidebar">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
          </svg>
        </button>
        <div className="flex items-center gap-2">
          <span className="text-lg font-bold text-arc-text-1 tracking-tight">ARC</span>
          <span className="text-[0.6875rem] font-semibold text-arc-gold-1 uppercase tracking-[0.1em]">Hub</span>
        </div>
      </div>

      <button onClick={onOpenCommandBar} className="hidden md:flex items-center gap-2 flex-1 max-w-lg mx-auto px-4 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-2 text-arc-text-3 hover:border-arc-gold-border hover:text-arc-text-2 transition-colors">
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <span className="text-sm">Search across all portals...</span>
        <kbd className="ml-auto text-[10px] font-mono bg-arc-bg-3 px-1.5 py-0.5 rounded border border-arc-border-1">⌘K</kbd>
      </button>

      <div className="flex items-center gap-3 shrink-0">
        {process.env.NODE_ENV !== 'production' && (
          <span className="text-[0.625rem] font-bold uppercase tracking-widest px-2 py-0.5 rounded-[var(--arc-radius-small)] bg-arc-info-dim text-arc-info">dev</span>
        )}
        {actor && (
          <div className="flex items-center gap-2 pl-3 border-l border-arc-border-1">
            <div className="w-7 h-7 rounded-full bg-arc-bg-3 border border-arc-border-2 flex items-center justify-center">
              <span className="text-[0.6875rem] font-semibold text-arc-text-2">
                {(actor.full_name ?? actor.actor_person_id ?? '?').charAt(0).toUpperCase()}
              </span>
            </div>
            <span className="text-[0.8125rem] text-arc-text-2 hidden sm:block">{actor.full_name ?? actor.actor_person_id}</span>
            <button onClick={() => logout()} className="ml-1 p-1 rounded text-arc-text-3 hover:text-arc-danger transition-colors" title="Sign out">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9" />
              </svg>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
