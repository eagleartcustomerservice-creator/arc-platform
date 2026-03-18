'use client';

import useAuth from '@arc/shared/hooks/useAuth';
import { useCortexRail, CortexAvatar } from '@arc/shared/components/CortexRail';

function CortexToggle() {
  const { toggle } = useCortexRail();
  return (
    <button
      onClick={toggle}
      className="p-1.5 rounded-lg text-arc-text-3 hover:text-arc-gold-1 hover:bg-arc-bg-2 transition-colors"
      title="Cortex AI Assistant"
    >
      <CortexAvatar size={22} />
    </button>
  );
}

export function CommunityTopBar({ onToggleMenu }: { onToggleMenu: () => void }) {
  const { actor, logout } = useAuth();

  return (
    <div className="flex items-center h-full px-4 max-w-[1400px] mx-auto gap-4">
      {/* Hamburger (mobile) */}
      <button onClick={onToggleMenu} className="p-1.5 rounded-lg text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1 transition-colors lg:hidden">
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
        </svg>
      </button>

      {/* Logo */}
      <a href="/" className="flex items-center gap-2 shrink-0">
        <span className="text-lg font-bold text-arc-text-1 tracking-tight">ARC</span>
        <span className="text-[0.6875rem] font-semibold text-arc-gold-1 uppercase tracking-[0.1em]">Community</span>
      </a>

      {/* Search */}
      <div className="flex-1 max-w-xl mx-auto hidden sm:block">
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-arc-border-1 bg-arc-bg-2 text-arc-text-3 hover:border-arc-gold-border transition-colors">
          <svg className="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <span className="text-sm">Search discussions, groups, people...</span>
        </div>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Notifications */}
        <a href="/notifications" className="relative p-1.5 rounded-lg text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-2 transition-colors" title="Notifications">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
          </svg>
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-400" />
        </a>

        {/* Messages */}
        <a href="/messages" className="relative p-1.5 rounded-lg text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-2 transition-colors" title="Messages">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z" />
          </svg>
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-arc-gold-1" />
        </a>

        <CortexToggle />

        {actor && (
          <div className="flex items-center gap-2 pl-2 border-l border-arc-border-1">
            <a href={`/profile/${actor.actor_person_id}`} className="flex items-center gap-2 hover:opacity-80 transition-opacity">
              <div className="w-7 h-7 rounded-full bg-arc-gold-dim border border-arc-border-2 flex items-center justify-center">
                <span className="text-[0.6875rem] font-semibold text-arc-gold-1">
                  {(actor.full_name ?? actor.actor_person_id ?? '?').charAt(0).toUpperCase()}
                </span>
              </div>
              <span className="text-[0.8125rem] text-arc-text-2 hidden md:block">{actor.full_name ?? actor.actor_person_id}</span>
            </a>
            <button onClick={() => logout()} className="p-1 rounded text-arc-text-3 hover:text-arc-danger transition-colors" title="Sign out">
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
