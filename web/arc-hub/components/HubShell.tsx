'use client';

import { useState, useEffect, useCallback, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import useAuth from '@arc/shared/hooks/useAuth';
import { HubSidebar } from './HubSidebar';
import { HubTopBar } from './HubTopBar';
import { CommandBar } from './CommandBar';
import { CortexPanel } from './CortexPanel';

const PUBLIC_ROUTES = new Set(['/login']);

export function HubShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isLoading, isAuthenticated } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [commandBarOpen, setCommandBarOpen] = useState(false);

  const isPublic = PUBLIC_ROUTES.has(pathname);

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublic) {
      router.replace('/login');
    }
  }, [isLoading, isAuthenticated, isPublic, router]);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); setCommandBarOpen((prev) => !prev); }
      if (e.key === 'Escape') { setCommandBarOpen(false); }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  const handleOpenCommandBar = useCallback(() => setCommandBarOpen(true), []);
  const handleCloseCommandBar = useCallback(() => setCommandBarOpen(false), []);

  if (isPublic) return <>{children}</>;

  if (isLoading || !isAuthenticated) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-arc-black">
        <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-arc-black">
      <aside className={[
        'fixed inset-y-0 left-0 z-40 bg-arc-bg-1 border-r border-arc-border-1 flex flex-col transition-[width] duration-[var(--arc-transition-base)] hidden lg:flex',
        collapsed ? 'w-[var(--arc-nav-collapsed)]' : 'w-[var(--arc-nav-width)]',
      ].join(' ')}>
        <div className="h-[var(--arc-topbar-height)] flex items-center px-4 border-b border-arc-border-1 shrink-0">
          <div className="flex items-center gap-2 overflow-hidden">
            <span className="text-lg font-bold text-arc-text-1 tracking-tight shrink-0">ARC</span>
            {!collapsed && <span className="text-[0.6875rem] font-semibold text-arc-gold-1 uppercase tracking-[0.1em] truncate">Hub</span>}
          </div>
        </div>
        <HubSidebar collapsed={collapsed} />
        <button onClick={() => setCollapsed(!collapsed)} className="h-10 flex items-center justify-center border-t border-arc-border-1 text-arc-text-3 hover:text-arc-text-2 transition-colors" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          <svg className={`w-4 h-4 transition-transform duration-[var(--arc-transition-base)] ${collapsed ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 19l-7-7 7-7" />
          </svg>
        </button>
      </aside>

      <div className={[
        'flex-1 flex flex-col min-h-screen transition-[margin] duration-[var(--arc-transition-base)]',
        collapsed ? 'lg:ml-[var(--arc-nav-collapsed)]' : 'lg:ml-[var(--arc-nav-width)]',
      ].join(' ')}>
        <header className="sticky top-0 z-50 h-[var(--arc-topbar-height)] bg-arc-bg-1/80 backdrop-blur-xl border-b border-arc-border-1 flex items-center px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)]">
          <HubTopBar onToggleSidebar={() => setCollapsed(!collapsed)} onOpenCommandBar={handleOpenCommandBar} sidebarCollapsed={collapsed} />
        </header>
        <main id="main-content" className="flex-1 px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-6">
          {children}
        </main>
      </div>
      <CortexPanel />
      {commandBarOpen && <CommandBar onClose={handleCloseCommandBar} />}
    </div>
  );
}
