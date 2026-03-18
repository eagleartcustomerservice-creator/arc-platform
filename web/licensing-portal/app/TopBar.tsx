'use client';

import Link from 'next/link';
import { useAuth } from '@arc/shared/hooks/useAuth';

export function TopBar() {
  const { actor, isAuthenticated, isLoading, logout } = useAuth();

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between h-[var(--arc-topbar-height)] px-6 lg:px-10 border-b border-arc-border-1 bg-arc-bg-1/80 backdrop-blur-xl">
      {/* Brand */}
      <Link href={isAuthenticated ? '/deals' : '/'} className="flex-1 flex items-center gap-2.5">
        <span className="text-lg font-bold tracking-tight text-arc-gold-1 font-display">ARC</span>
        <span className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-arc-purple-border bg-arc-purple-1/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-arc-purple-1">
          Licensing
        </span>
      </Link>

      {/* Center nav */}
      <nav className="hidden md:flex items-center gap-6">
        {isAuthenticated ? (
          <>
            <Link href="/deals" className="text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors">Overview</Link>
            <Link href="/deals/catalog" className="text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors">Catalog</Link>
            <Link href="/deals/my-deals" className="text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors">Deals</Link>
            <Link href="/deals/contracts" className="text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors">Contracts</Link>
          </>
        ) : (
          <>
            <Link href="/" className="text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors">Home</Link>
            <Link href="/use-cases" className="text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors">Use Cases</Link>
            <Link href="/pricing" className="text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors">Pricing</Link>
            <Link href="/terms" className="text-sm text-arc-text-2 hover:text-arc-text-1 transition-colors">Terms</Link>
          </>
        )}
      </nav>

      {/* Right actions */}
      <div className="flex-1 flex items-center justify-end gap-3">
        {isLoading ? (
          <div className="w-20 h-4 bg-arc-bg-3 rounded animate-pulse" />
        ) : isAuthenticated ? (
          <>
            <span className="text-xs text-arc-text-3 hidden sm:inline">{actor?.full_name}</span>
            <button
              onClick={() => logout()}
              className="px-4 py-1.5 text-xs font-semibold text-arc-text-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-purple-border hover:text-arc-text-1 transition-colors"
            >
              Sign Out
            </button>
          </>
        ) : (
          <Link
            href="/join"
            className="px-4 py-1.5 text-xs font-semibold bg-arc-gold-1 text-arc-black rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-gold-glow)] hover:bg-arc-gold-2 transition-colors"
          >
            Join
          </Link>
        )}
      </div>
    </header>
  );
}
