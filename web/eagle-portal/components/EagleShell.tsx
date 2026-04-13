'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { GlobalSearch } from './GlobalSearch';
import { NotificationCenter } from './NotificationCenter';
import { CollaborationPresence } from './CollaborationPresence';
import { LiveCursors } from './LiveCursors';
import { CortexRailProvider, CortexRail, useCortexRail, CortexAvatar } from '@arc/shared/components/CortexRail';
import { EagleNav } from './EagleNav';

const PUBLIC_ROUTES: string[] = ['/login'];

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(r + '/'));
}

function EagleCortexButton() {
  const { toggle } = useCortexRail();
  return (
    <div className="flex items-center gap-3 shrink-0">
      <CollaborationPresence />
      <button
        onClick={toggle}
        className="p-1.5 rounded-[var(--arc-radius-button)] text-arc-text-3 hover:text-arc-gold-1 hover:bg-arc-gold-dim transition-colors"
        aria-label="Toggle Cortex"
        title="Cortex (⌘⇧K)"
      >
        <CortexAvatar size={22} />
      </button>
    </div>
  );
}

export function EagleShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout, isAuthenticated, isLoading } = useAuth();

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  // Redirect unauthenticated users to login

  // Public routes get bare children (login page)
  if (isPublicRoute(pathname)) {
    return <>{children}</>;
  }

  // Still loading auth or not authenticated — show nothing while redirecting

  return (
    <CortexRailProvider scope="eagle">
      <div className="flex h-screen overflow-hidden cortex-content-offset">
        {/* ── Left-rail sidebar ──────────────── */}
        <aside className="hidden lg:flex lg:flex-col w-56 shrink-0 bg-arc-bg-1 border-r border-arc-border-1">
          <div className="flex items-center gap-2.5 h-[var(--arc-topbar-height)] px-5 border-b border-arc-border-1">
            <span className="text-lg font-bold tracking-tight text-[#f77f00] font-display">
              EAGLE
            </span>
            <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#f77f00] bg-[#f77f00]/10 rounded-[var(--arc-radius-pill)] border border-[#d62828]">
              Fulfillment
            </span>
          </div>

          <EagleNav />

          <div className="px-3 pb-2">
            <a
              href="https://docs.arc.art/manual"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 w-full rounded-[var(--arc-radius-button)] px-3 py-2 text-sm font-medium text-arc-text-3 hover:bg-arc-bg-3 hover:text-arc-text-1 transition-colors"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
              </svg>
              Platform Manual
            </a>
          </div>

          <div className="px-5 pb-4">
            <p className="text-[10px] text-arc-text-3 tracking-wide">
              Lab Console v1.2
            </p>
          </div>
        </aside>

        {/* ── Main content area ─────────────── */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-30 flex items-center justify-between h-[var(--arc-topbar-height)] px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] border-b border-arc-border-1 bg-arc-bg-1/70 backdrop-blur-xl supports-[backdrop-filter]:bg-arc-bg-1/60">
            {/* Left — identity */}
            <div className="flex items-center gap-3 shrink-0">
              <p className="text-sm font-medium text-arc-text-3 tracking-wide" aria-label="Current section">
                Print Lab
              </p>
              <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-arc-border-2 bg-arc-bg-2 text-xs font-semibold text-arc-text-2" aria-label="User avatar">
                T
              </span>
              <span className="text-xs text-arc-text-3">Technician</span>
              <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
              <button
                onClick={handleSignOut}
                className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
              >
                Sign Out
              </button>
            </div>

            {/* Center — search + notifications */}
            <div className="flex flex-1 items-center justify-center gap-3">
              <GlobalSearch />
              <NotificationCenter />
            </div>

            {/* Right — collaboration + AI */}
            <EagleCortexButton />
          </header>

          {/* Mobile nav fallback */}
          <div className="lg:hidden border-b border-arc-border-1 bg-arc-bg-1/80">
            <details>
              <summary className="cursor-pointer list-none px-[var(--arc-page-x)] py-3 text-sm font-medium text-arc-text-2 select-none">
                Navigation
              </summary>
              <div className="border-t border-arc-border-1 max-h-[50vh] overflow-y-auto">
                <EagleNav />
              </div>
            </details>
          </div>

          <main id="main-content" className="flex-1 overflow-y-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-6">
            {children}
          </main>
        </div>
      </div>

      <CortexRail />
      <LiveCursors />
    </CortexRailProvider>
  );
}
