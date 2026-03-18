'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import useSessionAuth from '@arc/shared/hooks/useSessionAuth';
import { CortexRailProvider, CortexRail } from '@arc/shared/components/CortexRail';

/* ------------------------------------------------------------------ */
/*  Nav items — icon paths use Heroicons (outline, 24x24 viewBox)     */
/* ------------------------------------------------------------------ */

const NAV_ITEMS = [
  {
    href: '/',
    label: 'Home',
    icon: 'M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6',
  },
  {
    href: '/works',
    label: 'Artwork Hub',
    icon: 'M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z',
  },
  {
    href: '/production',
    label: 'Production Tracker',
    icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
  },
  {
    href: '/editions',
    label: 'Token Manager',
    icon: 'M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z',
  },
  {
    href: '/revenue',
    label: 'Revenue Dashboard',
    icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  },
  {
    href: '/earnings',
    label: 'Earnings & Royalties',
    icon: 'M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  },
  {
    href: '/insights',
    label: 'Collector Insights',
    icon: 'M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z',
  },
  {
    href: '/payouts',
    label: 'Payouts',
    icon: 'M2.25 18.75a60.07 60.07 0 0115.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 013 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 00-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 01-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 003 15h-.75M15 10.5a3 3 0 11-6 0 3 3 0 016 0zm3 0h.008v.008H18V10.5zm-12 0h.008v.008H6V10.5z',
  },
] as const;

const SUPPORT_NAV = {
  href: '/support',
  label: 'Support',
  icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
} as const;

/* ------------------------------------------------------------------ */
/*  Sidebar NavLink with active gold left bar                          */
/* ------------------------------------------------------------------ */

function NavLink({
  href,
  label,
  icon,
}: {
  href: string;
  label: string;
  icon: string;
}) {
  return (
    <Link
      href={href}
      className="
        group relative flex items-center gap-3
        px-3 py-2.5 rounded-[var(--arc-radius-button)]
        text-sm font-medium text-arc-text-2
        transition-[color,background-color] duration-[var(--arc-transition-fast)]
        hover:bg-arc-bg-2 hover:text-arc-text-1
        aria-[current=page]:bg-arc-gold-dim
        aria-[current=page]:text-arc-gold-1
      "
    >
      {/* Gold active indicator bar */}
      <span
        className="
          absolute left-0 top-1/2 -translate-y-1/2
          w-[3px] h-5 rounded-r-full
          bg-arc-gold-1
          opacity-0 scale-y-0
          transition-all duration-[var(--arc-transition-fast)]
          group-aria-[current=page]:opacity-100
          group-aria-[current=page]:scale-y-100
        "
        aria-hidden="true"
      />
      <svg
        className="
          w-5 h-5 shrink-0 text-arc-text-3
          transition-colors duration-[var(--arc-transition-fast)]
          group-hover:text-arc-text-2
          group-aria-[current=page]:text-arc-gold-1
        "
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={1.5}
          d={icon}
        />
      </svg>
      {label}
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/*  Authenticated Shell                                                 */
/*  Renders sidebar + topbar when logged in; bare children when not.    */
/* ------------------------------------------------------------------ */

export default function AuthenticatedShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isAuthenticated, isLoading, actor, logout } = useSessionAuth();
  const pathname = usePathname();
  const redirectingRef = useRef(false);

  // Redirect to /login when session expires or user lands on a protected page
  // without a session (bookmark / back-button).  Runs once — the ref guard
  // prevents duplicate navigations.
  useEffect(() => {
    if (
      !isLoading &&
      !isAuthenticated &&
      pathname !== '/login' &&
      !redirectingRef.current
    ) {
      redirectingRef.current = true;
      window.location.replace('/login');
    }
  }, [isLoading, isAuthenticated, pathname]);

  // Still checking session — show spinner to avoid layout flash
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-arc-gold-1 border-t-transparent rounded-full" />
      </div>
    );
  }

  // Not authenticated — render login page children, or spinner while redirect fires
  if (!isAuthenticated) {
    if (pathname === '/login') {
      return <>{children}</>;
    }
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="animate-spin h-8 w-8 border-4 border-arc-gold-1 border-t-transparent rounded-full" />
      </div>
    );
  }

  // Authenticated — full chrome with sidebar + topbar
  return (
    <CortexRailProvider scope="artist">
    <div className="flex min-h-screen cortex-content-offset">
      {/* -- Left Rail Sidebar ----------------------------------- */}
      <aside
        className="
          hidden lg:flex lg:flex-col
          w-[var(--arc-nav-width)] shrink-0
          bg-arc-bg-1 border-r border-arc-border-1
          fixed inset-y-0 left-0 z-[var(--arc-z-nav,40)]
        "
      >
        {/* Logo */}
        <div className="h-[var(--arc-topbar-height)] flex items-center px-5 border-b border-arc-border-1">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="text-xl font-bold text-arc-text-1 tracking-tight">ARC</span>
            <span className="text-[0.55rem] font-semibold text-arc-gold-1 uppercase tracking-[0.18em]">Creator</span>
          </Link>
        </div>

        {/* Primary Navigation */}
        <nav
          className="flex-1 overflow-y-auto px-3 py-4 space-y-1"
          aria-label="Primary navigation"
        >
          {NAV_ITEMS.map(({ href, label, icon }) => (
            <NavLink key={href} href={href} label={label} icon={icon} />
          ))}
        </nav>

        {/* Support + Logout — separated at bottom */}
        <div className="px-3 pb-4 border-t border-arc-border-1 pt-3 space-y-1">
          <NavLink
            href={SUPPORT_NAV.href}
            label={SUPPORT_NAV.label}
            icon={SUPPORT_NAV.icon}
          />
          <button
            type="button"
            onClick={() => logout()}
            className="
              group relative flex items-center gap-3 w-full
              px-3 py-2.5 rounded-[var(--arc-radius-button)]
              text-sm font-medium text-arc-text-3
              transition-[color,background-color] duration-[var(--arc-transition-fast)]
              hover:bg-arc-danger/10 hover:text-arc-danger
            "
          >
            <svg
              className="
                w-5 h-5 shrink-0 text-arc-text-3
                transition-colors duration-[var(--arc-transition-fast)]
                group-hover:text-arc-danger
              "
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3-3l3-3m0 0l-3-3m3 3H9"
              />
            </svg>
            Sign Out
          </button>
        </div>
      </aside>

      {/* -- Main Column ----------------------------------------- */}
      <div className="flex-1 flex flex-col lg:pl-[var(--arc-nav-width)]">
        {/* Top Bar */}
        <header
          className="
            sticky top-0 z-[var(--arc-z-topbar,50)]
            h-[var(--arc-topbar-height)]
            flex items-center justify-between
            px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)]
            border-b border-arc-border-1
            bg-arc-bg-1/80 backdrop-blur-xl
            supports-[backdrop-filter]:bg-arc-bg-1/60
          "
        >
          <p className="text-sm font-semibold text-arc-text-1 font-display tracking-tight" aria-label="Current section">
            Creator Dashboard
          </p>

          <div className="flex items-center gap-3">
            {/* User identity pill */}
            {actor && (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-arc-bg-2 border border-arc-border-1 text-xs text-arc-text-2">
                <span className="w-1.5 h-1.5 rounded-full bg-arc-success" />
                {(actor as any).full_name || actor.actor_person_id}
              </span>
            )}

            {/* Notification bell */}
            <button
              type="button"
              className="
                p-1.5 rounded-[var(--arc-radius-button)]
                text-arc-text-3 hover:text-arc-text-1
                hover:bg-arc-bg-2
                transition-colors duration-[var(--arc-transition-fast)]
              "
              aria-label="Notifications"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                />
              </svg>
            </button>

            {/* Hamburger menu (mobile toggle / settings) */}
            <button
              type="button"
              className="
                p-1.5 rounded-[var(--arc-radius-button)]
                text-arc-text-3 hover:text-arc-text-1
                hover:bg-arc-bg-2
                transition-colors duration-[var(--arc-transition-fast)]
              "
              aria-label="Menu"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                  d="M4 6h16M4 12h16M4 18h16"
                />
              </svg>
            </button>
          </div>
        </header>

        {/* Content Area */}
        <main
          id="main-content"
          className="
            flex-1
            px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)]
            py-[var(--arc-section-gap)]
          "
        >
          {children}
        </main>
      </div>
    </div>
    <CortexRail />
    </CortexRailProvider>
  );
}
