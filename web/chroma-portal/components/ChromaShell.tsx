'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { NavSidebar } from './NavSidebar';
import { TopBar } from './TopBar';
import { LiveCursors } from './LiveCursors';
import { CortexRailProvider, CortexRail } from '@arc/shared/components/CortexRail';
import { PersistentStudio } from './studio/PersistentStudio';
import { StudioReturnButton } from './studio/StudioReturnButton';

const PUBLIC_ROUTES: string[] = ['/login'];

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(r + '/'));
}

export function ChromaShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  // Redirect unauthenticated users to login
  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicRoute(pathname)) {
      router.replace('/login');
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  // Public routes get bare children (login page)
  if (isPublicRoute(pathname)) {
    return <>{children}</>;
  }

  // Still loading auth or not authenticated — show nothing while redirecting
  if (isLoading || !isAuthenticated) {
    return null;
  }

  // Authenticated — full shell
  return (
    <CortexRailProvider scope="chroma">
      <div className="flex h-screen overflow-hidden cortex-content-offset">
        <NavSidebar />
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <TopBar />
          <div className="flex-1 overflow-y-auto">
            <main id="main-content" className="px-[var(--arc-page-x)] py-[var(--arc-section-gap)] lg:px-[var(--arc-page-x-lg)]">
              {children}
            </main>
          </div>
        </div>
      </div>

      <PersistentStudio />
      <StudioReturnButton />
      <CortexRail />
      <LiveCursors />
    </CortexRailProvider>
  );
}
