'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { useEventStream } from '@arc/shared/hooks/useEventStream';
import { useDaylightMode } from '@arc/shared/hooks/useDaylightMode';
import { PersonalAIProvider } from '@/lib/personalAI/usePersonalAI';
import { DateTimeWidget } from './DateTimeWidget';
import { PersonalCanvasModal } from './PersonalCanvasModal';

const PUBLIC_ROUTES: string[] = ['/login'];

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(r + '/'));
}

export function CortexAIShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router   = useRouter();
  const { logout, isAuthenticated, isLoading, actor } = useAuth();
  const { connected } = useEventStream({ autoConnect: true });
  const { daylight, toggle: toggleDaylight } = useDaylightMode();

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicRoute(pathname)) {
      router.push('/login');
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  if (isPublicRoute(pathname)) {
    return <>{children}</>;
  }

  return (
    <PersonalAIProvider>
      <div className="flex h-screen flex-col overflow-hidden">
        {/* ── Thin topbar — 3-column grid ──────────────────── */}
        <header className="sticky top-0 z-[30] grid grid-cols-[1fr_auto_1fr] h-12 shrink-0 items-center border-b border-arc-border-1/50 bg-[#0E0F14]/60 backdrop-blur-xl px-4">

          {/* Left: brand */}
          <div className="flex items-center gap-2.5">
            <span className="text-lg font-bold tracking-tight text-arc-gold-1 font-display">
              ARC CORTEX
            </span>
            <span className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-cyan-400">
              CONSTELLATION
            </span>
          </div>

          {/* Center: Personal AI front door */}
          <DateTimeWidget />

          {/* Right: system controls */}
          <div className="flex items-center gap-3 justify-end">
            <button
              onClick={toggleDaylight}
              title={daylight ? 'Night mode' : 'Daylight mode'}
              className="text-arc-text-3 hover:text-arc-gold-1 transition-colors"
            >
              {daylight ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>
                  <line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
                  <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                  <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
                  <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
                </svg>
              )}
            </button>

            {/* Status dot + identity */}
            <div className="flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${connected ? 'bg-emerald-400' : 'bg-arc-text-3'}`}
                title={connected ? 'Connected' : 'Disconnected'}
              />
              <span className="text-xs text-arc-text-2">
                {actor?.full_name || actor?.actor_person_id || '—'}
              </span>
            </div>

            <span className="h-3 w-px bg-arc-border-2" aria-hidden="true" />

            <button
              onClick={handleSignOut}
              className="text-xs text-arc-text-2 hover:text-arc-text-1 transition-colors"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* ── Main content ── */}
        <main id="main-content" className="flex-1 min-h-0">
          {children}
        </main>

        {/* Personal Canvas — fullscreen overlay, renders null when closed */}
        <PersonalCanvasModal />
      </div>
    </PersonalAIProvider>
  );
}
