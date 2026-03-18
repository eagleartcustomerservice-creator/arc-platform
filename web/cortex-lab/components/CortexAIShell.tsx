'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { useEventStream } from '@arc/shared/hooks/useEventStream';

const PUBLIC_ROUTES: string[] = ['/login'];

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(r + '/'));
}

export function CortexAIShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout, isAuthenticated, isLoading, actor } = useAuth();
  const { connected } = useEventStream({ autoConnect: !isPublicRoute(pathname) });

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicRoute(pathname)) {
      router.replace('/login');
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  if (isPublicRoute(pathname)) {
    return <>{children}</>;
  }

  if (isLoading || !isAuthenticated) {
    return null;
  }

  return (
    <div className="flex h-screen flex-col">
      {/* ── Thin topbar ──────────────────────────────── */}
      <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center border-b border-arc-border-1 bg-arc-bg-1 px-4">
        <div className="flex items-center gap-2.5">
          <span className="text-lg font-bold tracking-tight text-arc-gold-1 font-display">CORTEX UNIVERSE</span>
          <span className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-cyan-400">
            LAB
          </span>
        </div>

        <div className="flex-1" />

        <div className="flex items-center gap-4">
          {/* Connection status */}
          <div className="flex items-center gap-1.5">
            <span
              className={`inline-block h-2 w-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-arc-text-3'}`}
              title={connected ? 'Connected' : 'Disconnected'}
            />
            <span className="text-[11px] text-arc-text-3">
              {connected ? 'Connected' : 'Offline'}
            </span>
          </div>

          {/* Member profile */}
          {actor && (
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-cyan-500/20 border border-cyan-500/30 text-xs font-semibold text-cyan-400">
                M
              </span>
              <span className="text-xs text-arc-text-2">
                Marshall
              </span>
            </div>
          )}

          <button
            onClick={handleSignOut}
            className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
          >
            Sign Out
          </button>
        </div>
      </header>

      {/* ── Main content (no padding — chat fills viewport) ── */}
      <main id="main-content" className="flex-1 min-h-0">
        {children}
      </main>
    </div>
  );
}
