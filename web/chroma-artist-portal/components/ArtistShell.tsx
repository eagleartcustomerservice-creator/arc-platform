'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@arc/shared/hooks/useAuth';

const PUBLIC_ROUTES = ['/login'];

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(r + '/'));
}

export function ArtistShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicRoute(pathname)) {
      router.replace('/login');
    }
  }, [isAuthenticated, isLoading, pathname, router]);

  // Login page renders bare (no chrome)
  if (isPublicRoute(pathname)) {
    return <>{children}</>;
  }

  // Loading / unauthenticated — blank while redirect fires
  if (isLoading || !isAuthenticated) {
    return null;
  }

  // Document list pages get a standard header + scrollable content area
  const isEditorPage = pathname.startsWith('/artist/') && pathname.split('/').length >= 3;

  if (isEditorPage) {
    // Editor: full-screen, no overflow — canvas fills viewport
    return (
      <div className="flex flex-col h-screen overflow-hidden">
        {children}
      </div>
    );
  }

  // List / dashboard pages
  return (
    <div className="flex flex-col min-h-screen">
      <header className="sticky top-0 z-40 flex items-center justify-between h-[var(--arc-topbar-height)] px-6 bg-arc-bg-1 border-b border-arc-border-1">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold text-arc-text-1 tracking-tight">CHROMA</span>
          <span className="text-[0.55rem] font-semibold text-[#67e8f9] uppercase tracking-[0.18em]">Master Artist</span>
        </div>
        <LogoutButton />
      </header>
      <main id="main-content" className="flex-1 overflow-y-auto px-6 py-8">
        {children}
      </main>
    </div>
  );
}

function LogoutButton() {
  const { logout } = useAuth();
  return (
    <button
      onClick={() => logout()}
      className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
    >
      Sign out
    </button>
  );
}
