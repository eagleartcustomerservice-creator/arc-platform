'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { useRuntimePayload } from '../hooks/useRuntimePayload';
import { RightDiagnosticsRail } from './runtime/RightDiagnosticsRail';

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

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };


  if (isPublicRoute(pathname)) {
    return <>{children}</>;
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
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-arc-gold-border bg-arc-gold-dim text-xs font-semibold text-arc-gold-1" aria-label="Cortex avatar">J</span>
            <span className="text-xs text-arc-text-3">Ops Admin</span>
          </div>
          <div className="flex-1" />
          <div className="flex items-center gap-3 shrink-0">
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
