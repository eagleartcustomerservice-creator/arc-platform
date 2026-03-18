'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@arc/shared/hooks/useAuth';

const PUBLIC_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/discover', label: 'Discover' },
  { href: '/market', label: 'Market' },
  { href: '/ipo', label: 'IPOs' },
  { href: '/analytics', label: 'Analytics' },
  { href: '/leaderboard', label: 'Leaderboard' },
];

const AUTH_LINKS = [
  { href: '/portfolio', label: 'Portfolio' },
  { href: '/orders', label: 'Orders' },
  { href: '/watchlist', label: 'Watchlist' },
  { href: '/governance', label: 'Governance' },
];

export function ExchangeTopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, isLoading, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  const allLinks = isAuthenticated ? [...PUBLIC_LINKS, ...AUTH_LINKS] : PUBLIC_LINKS;

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(href + '/');
  };

  if (pathname === '/login') return null;

  return (
    <header className="sticky top-0 z-50 border-b border-arc-border-1 bg-arc-bg-1/80 backdrop-blur-xl supports-[backdrop-filter]:bg-arc-bg-1/60">
      <div className="relative flex items-center h-[var(--arc-topbar-height)] px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] max-w-[1440px] mx-auto">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 shrink-0">
          <span className="text-lg font-bold tracking-tight text-[var(--exchange-accent)] font-display">
            ARC
          </span>
          <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[var(--exchange-accent)] bg-[var(--exchange-accent-dim)] rounded-[var(--arc-radius-pill)] border border-[var(--exchange-accent-border)]">
            Exchange
          </span>
        </Link>

        {/* Desktop nav — centered absolutely */}
        <nav className="hidden lg:flex items-center gap-1 absolute left-1/2 -translate-x-1/2" aria-label="Main navigation">
          {allLinks.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={[
                'px-3 py-1.5 text-sm font-medium rounded-[var(--arc-radius-button)] transition-colors',
                isActive(href)
                  ? 'text-[var(--exchange-accent)] bg-[var(--exchange-accent-dim)]'
                  : 'text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-3',
              ].join(' ')}
              aria-current={isActive(href) ? 'page' : undefined}
            >
              {label}
            </Link>
          ))}
        </nav>

        {/* Right side */}
        <div className="flex items-center gap-3 ml-auto">
          {!isLoading && (
            <>
              {isAuthenticated ? (
                <div className="flex items-center gap-3">
                  <span className="hidden lg:inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--exchange-accent-border)] bg-[var(--exchange-accent-dim)] text-xs font-semibold text-[var(--exchange-accent)]">
                    C
                  </span>
                  <button
                    onClick={handleSignOut}
                    className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
                  >
                    Sign Out
                  </button>
                </div>
              ) : (
                <Link
                  href="/login"
                  className="px-4 py-1.5 text-sm font-semibold rounded-[var(--arc-radius-button)] bg-[var(--exchange-accent)] text-white hover:bg-[var(--exchange-accent-hover)] transition-colors"
                >
                  Sign In
                </Link>
              )}
            </>
          )}

          {/* Mobile menu toggle */}
          <button
            className="lg:hidden p-2 text-arc-text-3 hover:text-arc-text-1"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
              {mobileOpen ? (
                <path d="M5 5l10 10M15 5L5 15" />
              ) : (
                <path d="M3 6h14M3 10h14M3 14h14" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile nav */}
      {mobileOpen && (
        <nav className="lg:hidden border-t border-arc-border-1 bg-arc-bg-1 px-[var(--arc-page-x)] py-3">
          <div className="flex flex-col gap-1">
            {allLinks.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMobileOpen(false)}
                className={[
                  'px-3 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] transition-colors',
                  isActive(href)
                    ? 'text-[var(--exchange-accent)] bg-[var(--exchange-accent-dim)]'
                    : 'text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-3',
                ].join(' ')}
              >
                {label}
              </Link>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
