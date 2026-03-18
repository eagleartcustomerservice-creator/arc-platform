'use client';

import { useState, type ReactNode } from 'react';

/**
 * ARC AppShell — Global layout frame for all portals
 *
 * Structure: Left rail nav (collapsible) + Top bar + Main content area
 * Background: matte black, metallic highlights on nav/topbar
 */

export interface AppShellProps {
  children: ReactNode;
  sidebar: ReactNode;
  topbar: ReactNode;
  /** Portal identity label */
  portal: string;
  /** Portal accent override (default: gold-1) */
  portalColor?: string;
}

export function AppShell({ children, sidebar, topbar, portal }: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className="flex min-h-screen bg-arc-black">
      {/* Sidebar rail */}
      <aside
        className={[
          'fixed inset-y-0 left-0 z-[var(--arc-z-nav,40)]',
          'bg-arc-bg-1 border-r border-arc-border-1',
          'flex flex-col transition-[width] duration-[var(--arc-transition-base)]',
          'hidden lg:flex',
          collapsed ? 'w-[var(--arc-nav-collapsed)]' : 'w-[var(--arc-nav-width)]',
        ].join(' ')}
      >
        {/* Logo + portal badge */}
        <div className="h-[var(--arc-topbar-height)] flex items-center px-4 border-b border-arc-border-1 shrink-0">
          <div className="flex items-center gap-2 overflow-hidden">
            <span className="text-lg font-bold text-arc-text-1 tracking-tight shrink-0">ARC</span>
            {!collapsed && (
              <span className="text-[0.6875rem] font-semibold text-arc-gold-1 uppercase tracking-[0.1em] truncate">
                {portal}
              </span>
            )}
          </div>
        </div>

        {/* Nav items */}
        <nav className="flex-1 overflow-y-auto py-3 px-2">
          {sidebar}
        </nav>

        {/* Collapse toggle */}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="h-10 flex items-center justify-center border-t border-arc-border-1 text-arc-text-3 hover:text-arc-text-2 transition-colors"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <svg
            className={`w-4 h-4 transition-transform duration-[var(--arc-transition-base)] ${collapsed ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
      </aside>

      {/* Main area */}
      <div
        className={[
          'flex-1 flex flex-col min-h-screen transition-[margin] duration-[var(--arc-transition-base)]',
          collapsed ? 'lg:ml-[var(--arc-nav-collapsed)]' : 'lg:ml-[var(--arc-nav-width)]',
        ].join(' ')}
      >
        {/* Top bar */}
        <header className="sticky top-0 z-[var(--arc-z-topbar,50)] h-[var(--arc-topbar-height)] bg-arc-bg-1/80 backdrop-blur-xl border-b border-arc-border-1 flex items-center px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)]">
          {topbar}
        </header>

        {/* Content */}
        <main className="flex-1 px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-6">
          {children}
        </main>
      </div>
    </div>
  );
}

export default AppShell;
