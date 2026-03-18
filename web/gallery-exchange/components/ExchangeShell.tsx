'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { CortexRailProvider, CortexRail, useCortexRail, CortexAvatar } from '@arc/shared/components/CortexRail';
import { ExchangeNav } from './ExchangeNav';

const PUBLIC_ROUTES: string[] = ['/login'];

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(r + '/'));
}

function ExchangeCortexButton() {
  const { toggle } = useCortexRail();
  return (
    <div className="flex items-center gap-3 shrink-0">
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

export function ExchangeShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout, isAuthenticated, isLoading } = useAuth();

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
    <CortexRailProvider scope="marketplace">
      <div className="flex h-screen overflow-hidden cortex-content-offset">
        <aside className="hidden lg:flex lg:flex-col w-56 shrink-0 bg-arc-bg-1 border-r border-arc-border-1 overflow-y-auto">
          <div className="flex items-center gap-2.5 h-[var(--arc-topbar-height)] px-5 border-b border-arc-border-1">
            <span className="text-lg font-bold tracking-tight text-[var(--exchange-accent)] font-display">
              GALLERY
            </span>
            <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[var(--exchange-accent)] bg-[var(--exchange-accent-dim)] rounded-[var(--arc-radius-pill)] border border-[var(--exchange-accent-border)]">
              Art Shares
            </span>
          </div>

          <ExchangeNav />

          <div className="mt-auto px-5 py-4 border-t border-arc-border-1">
            <p className="text-[10px] text-arc-text-3 tracking-wide mb-1">
              Gallery Exchange v1.0
            </p>
            <p className="text-[9px] text-arc-text-3/60 leading-relaxed">
              Fractional art shares involve risk. Past performance is not indicative of future results.
            </p>
          </div>
        </aside>

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header className="sticky top-0 z-30 flex items-center justify-between h-[var(--arc-topbar-height)] px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] border-b border-arc-border-1 bg-arc-bg-1/70 backdrop-blur-xl supports-[backdrop-filter]:bg-arc-bg-1/60">
            <div className="flex items-center gap-3 shrink-0">
              <p className="text-sm font-medium text-arc-text-3 tracking-wide" aria-label="Current section">
                Exchange
              </p>
              <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-arc-border-2 bg-arc-bg-2 text-xs font-semibold text-arc-text-2" aria-label="User avatar">
                C
              </span>
              <span className="text-xs text-arc-text-3">Collector</span>
              <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
              <button
                onClick={handleSignOut}
                className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
              >
                Sign Out
              </button>
            </div>

            <div className="flex-1" />

            <ExchangeCortexButton />
          </header>

          <div className="lg:hidden border-b border-arc-border-1 bg-arc-bg-1/80">
            <details>
              <summary className="cursor-pointer list-none px-[var(--arc-page-x)] py-3 text-sm font-medium text-arc-text-2 select-none">
                Navigation
              </summary>
              <div className="border-t border-arc-border-1 max-h-[50vh] overflow-y-auto">
                <ExchangeNav />
              </div>
            </details>
          </div>

          <div className="flex-1 overflow-y-auto">
          <main id="main-content" className="px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-6">
            {children}
          </main>

          {/* Footer */}
          <footer className="border-t border-arc-border-1 px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 text-xs text-arc-text-3 mb-4">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-2">Exchange</p>
                <ul className="space-y-1">
                  <li><a href="/" className="hover:text-arc-text-1 transition-colors">Overview</a></li>
                  <li><a href="/discover" className="hover:text-arc-text-1 transition-colors">Discover</a></li>
                  <li><a href="/analytics" className="hover:text-arc-text-1 transition-colors">Analytics</a></li>
                </ul>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-2">Trading</p>
                <ul className="space-y-1">
                  <li><a href="/trade" className="hover:text-arc-text-1 transition-colors">Quick Trade</a></li>
                  <li><a href="/orders" className="hover:text-arc-text-1 transition-colors">My Orders</a></li>
                  <li><a href="/trades" className="hover:text-arc-text-1 transition-colors">Trade History</a></li>
                </ul>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-2">Portfolio</p>
                <ul className="space-y-1">
                  <li><a href="/portfolio" className="hover:text-arc-text-1 transition-colors">Holdings</a></li>
                  <li><a href="/dividends" className="hover:text-arc-text-1 transition-colors">Dividends</a></li>
                </ul>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-2">Governance</p>
                <ul className="space-y-1">
                  <li><a href="/governance" className="hover:text-arc-text-1 transition-colors">Proposals</a></li>
                </ul>
              </div>
            </div>
            <div className="border-t border-arc-border-1 pt-4">
              <p className="text-[10px] text-arc-text-3/60 leading-relaxed">
                Gallery Exchange is a fractional art ownership platform. Investing in fractional art shares involves risk including the potential loss of principal.
                Share prices may fluctuate and past performance is not indicative of future results. A 2.5% transaction fee applies to all executed trades.
                This platform does not provide investment advice. Please consult a qualified financial advisor before making investment decisions.
              </p>
              <p className="text-[10px] text-arc-text-3/40 mt-2">
                Gallery Exchange v1.0 &middot; ARC Platform
              </p>
            </div>
          </footer>
          </div>
        </div>
      </div>

      <CortexRail />
    </CortexRailProvider>
  );
}
