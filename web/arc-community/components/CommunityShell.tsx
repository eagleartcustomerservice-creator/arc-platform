'use client';

import { useState, useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import useAuth from '@arc/shared/hooks/useAuth';
import { CortexRailProvider, CortexRail } from '@arc/shared/components/CortexRail';
import { CommunitySidebar } from './CommunitySidebar';
import { CommunityTopBar } from './CommunityTopBar';
import { TrendingSidebar } from './TrendingSidebar';

const PUBLIC_ROUTES = new Set(['/login']);

export function CommunityShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isLoading, isAuthenticated } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isPublic = PUBLIC_ROUTES.has(pathname);

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublic) {
      router.replace('/login');
    }
  }, [isLoading, isAuthenticated, isPublic, router]);

  if (isPublic) return <>{children}</>;

  if (isLoading || !isAuthenticated) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-arc-black">
        <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <CortexRailProvider scope="community">
      <div className="min-h-screen bg-arc-black cortex-content-offset">
        {/* Top bar */}
        <header className="sticky top-0 z-50 h-12 bg-arc-bg-1/90 backdrop-blur-xl border-b border-arc-border-1">
          <CommunityTopBar onToggleMenu={() => setMobileMenuOpen(!mobileMenuOpen)} />
        </header>

        {/* Three-column layout */}
        <div className="max-w-[1400px] mx-auto flex">
          {/* Left sidebar — nav + communities */}
          <aside className="hidden lg:block w-60 shrink-0 sticky top-12 h-[calc(100vh-3rem)] overflow-y-auto border-r border-arc-border-1 py-3 px-2">
            <CommunitySidebar />
          </aside>

          {/* Mobile sidebar overlay */}
          {mobileMenuOpen && (
            <div className="fixed inset-0 z-40 lg:hidden">
              <div className="absolute inset-0 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
              <aside className="absolute left-0 top-12 bottom-0 w-72 bg-arc-bg-1 border-r border-arc-border-1 overflow-y-auto py-3 px-2">
                <CommunitySidebar />
              </aside>
            </div>
          )}

          {/* Main content */}
          <main id="main-content" className="flex-1 min-w-0 px-4 lg:px-6 py-4">
            {children}
          </main>

          {/* Right sidebar — trending + info */}
          <aside className="hidden xl:block w-72 shrink-0 sticky top-12 h-[calc(100vh-3rem)] overflow-y-auto border-l border-arc-border-1 py-3 px-3">
            <TrendingSidebar />
          </aside>
        </div>
      </div>

      <CortexRail />
    </CortexRailProvider>
  );
}
