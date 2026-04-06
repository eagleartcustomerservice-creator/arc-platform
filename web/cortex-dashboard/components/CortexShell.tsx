'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { useRuntimePayload } from '../hooks/useRuntimePayload';
import { RightDiagnosticsRail } from './runtime/RightDiagnosticsRail';
import { useDaylightMode } from '@arc/shared/hooks/useDaylightMode';

/* ── Nav structure ─────────────────────────────────────────── */

interface NavItem { href: string; label: string }
interface NavSection { heading: string; items: NavItem[] }

const NAV_SECTIONS: NavSection[] = [
  {
    heading: 'Overview',
    items: [
      { href: '/', label: 'System Status' },
      { href: '/field', label: 'Cognitive Field' },
    ],
  },
  {
    heading: 'Cognitive',
    items: [
      { href: '/intent', label: 'Intent Engine' },
      { href: '/world', label: 'World Model' },
      { href: '/workspace', label: 'Workspace' },
      { href: '/grid', label: 'Execution Grid' },
    ],
  },
  {
    heading: 'Execution',
    items: [
      { href: '/tasks', label: 'Active Tasks' },
      { href: '/goals', label: 'Goal Engine' },
      { href: '/agents', label: 'Agent Pool' },
    ],
  },
  {
    heading: 'Intelligence',
    items: [
      { href: '/learning', label: 'Learning Engine' },
      { href: '/knowledge', label: 'Knowledge Graph' },
      { href: '/memory', label: 'Memory & Context' },
      { href: '/intelligence', label: 'Intelligence Hub' },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { href: '/operations', label: 'Operations Center' },
    ],
  },
  {
    heading: 'Command',
    items: [
      { href: '/console', label: 'Cortex Console' },
    ],
  },
  {
    heading: 'PTT Runtime',
    items: [
      { href: '/checkpoints', label: 'Checkpoints' },
    ],
  },
];

/** Routes that render their own full-page layout (no sidebar/header). */
const PUBLIC_ROUTES: string[] = ['/login'];

/** Routes that keep the sidebar but use full-viewport (no padding/scroll). */
const FULL_VIEWPORT_ROUTES: string[] = ['/field', '/intent', '/world', '/workspace', '/grid'];

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(r + '/'));
}

export function CortexShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout, isAuthenticated, isLoading } = useAuth();
  const { payload } = useRuntimePayload();
  const { daylight, toggle: toggleDaylight } = useDaylightMode();

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  // Redirect unauthenticated users to login for all protected routes
  useEffect(() => {
    if (!isPublicRoute(pathname) && !isLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  if (isPublicRoute(pathname)) {
    return <>{children}</>;
  }

  // Show spinner while auth is being verified, and block children from mounting
  // (prevents polling hooks from firing unauthenticated requests)
  if (isLoading || !isAuthenticated) {
    return (
      <div className="min-h-screen bg-arc-black flex items-center justify-center">
        <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
          <path fill="var(--arc-gold-1)" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden">
      {/* ── Left-rail sidebar ────────────────────────── */}
      <aside className="hidden lg:flex lg:flex-col w-56 shrink-0 border-r border-arc-border-1 bg-arc-bg-1">
        <div className="flex h-[var(--arc-topbar-height)] shrink-0 items-center gap-2.5 border-b border-arc-border-1 px-6">
          <span className="text-lg font-bold tracking-tight text-arc-gold-1 font-display">CORTEX</span>
          <span className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-arc-gold-border bg-arc-gold-dim px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-arc-gold-1">
            Control
          </span>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Cortex navigation">
          {NAV_SECTIONS.map((section) => (
            <div key={section.heading} className="mb-5">
              <h2 className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
                {section.heading}
              </h2>
              <ul role="list" className="space-y-1">
                {section.items.map(({ href, label }) => {
                  const isActive = pathname === href || (href !== '/' && pathname.startsWith(href));
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        className={[
                          'block rounded-[var(--arc-radius-button)] px-3 py-2.5 text-sm font-medium transition-[color,background-color] duration-[var(--arc-transition-fast)] focus-visible:outline-offset-[-2px]',
                          isActive
                            ? 'bg-arc-gold-dim text-arc-gold-1'
                            : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
                        ].join(' ')}
                      >
                        {label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="shrink-0 border-t border-arc-border-1 px-4 py-3">
          <p className="text-[11px] text-arc-text-3">Cortex Cognitive Core v1.0</p>
        </div>
      </aside>

      {/* ── Main column ──────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-[var(--arc-topbar-height)] items-center border-b border-arc-border-1 bg-arc-bg-1/80 px-[var(--arc-page-x)] backdrop-blur-xl lg:px-[var(--arc-page-x-lg)]">
          <div className="flex items-center gap-3 shrink-0">
            <p className="text-sm font-medium text-arc-text-3" aria-label="Current section">Control Dashboard</p>
            <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-label="Cortex avatar" className="shrink-0">
              <circle cx="14" cy="14" r="13" stroke="var(--arc-gold-1)" strokeWidth="1.5" fill="none" />
              <circle cx="14" cy="14" r="11" fill="var(--arc-bg-2)" />
              <path d="M14 7L18.1 8.3L20.7 11.8L20.7 16.2L18.1 19.7L14 21L9.9 19.7L7.3 16.2L7.3 11.8L9.9 8.3Z" stroke="var(--arc-gold-1)" strokeWidth="1" strokeLinejoin="round" fill="none" />
              <line x1="14" y1="14" x2="14"   y2="7"    stroke="var(--arc-gold-1)" strokeWidth="0.75" opacity="0.7" />
              <line x1="14" y1="14" x2="20.7" y2="11.8" stroke="var(--arc-gold-1)" strokeWidth="0.75" opacity="0.7" />
              <line x1="14" y1="14" x2="18.1" y2="19.7" stroke="var(--arc-gold-1)" strokeWidth="0.75" opacity="0.7" />
              <line x1="14" y1="14" x2="9.9"  y2="19.7" stroke="var(--arc-gold-1)" strokeWidth="0.75" opacity="0.7" />
              <line x1="14" y1="14" x2="7.3"  y2="11.8" stroke="var(--arc-gold-1)" strokeWidth="0.75" opacity="0.7" />
              <circle cx="14" cy="14" r="1.2" fill="var(--arc-gold-1)" />
            </svg>
            <span className="text-xs text-arc-text-3">Ops Admin</span>
          </div>
          <div className="flex-1" />
          <div className="flex items-center gap-3 shrink-0">
            {/* Daylight toggle */}
            <button
              onClick={toggleDaylight}
              title={daylight ? 'Switch to night mode' : 'Switch to daylight mode'}
              className="text-arc-text-3 hover:text-arc-gold-1 transition-colors"
            >
              {daylight ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>
                  <line x1="12" y1="1" x2="12" y2="3"/>
                  <line x1="12" y1="21" x2="12" y2="23"/>
                  <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
                  <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                  <line x1="1" y1="12" x2="3" y2="12"/>
                  <line x1="21" y1="12" x2="23" y2="12"/>
                  <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
                  <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
                </svg>
              )}
            </button>
            <button
              onClick={handleSignOut}
              className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
            >
              Sign Out
            </button>
          </div>
        </header>
        {/* ── Content row (main + right PTT rail) ──── */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <main
            id="main-content"
            className={
              FULL_VIEWPORT_ROUTES.includes(pathname)
                ? 'flex-1 overflow-hidden'
                : 'flex-1 overflow-y-auto px-[var(--arc-page-x)] py-[var(--arc-section-gap)] lg:px-[var(--arc-page-x-lg)]'
            }
          >
            {children}
          </main>

          {/* PTT Diagnostics Rail — hidden on public/full-viewport routes */}
          {!FULL_VIEWPORT_ROUTES.includes(pathname) && payload && (
            <RightDiagnosticsRail
              routingState={payload.routingState}
              thresholdState={payload.thresholdState}
              modeState={payload.modeState}
            />
          )}
        </div>
      </div>
    </div>
  );
}
