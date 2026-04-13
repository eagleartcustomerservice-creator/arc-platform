'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import useAuth from '@arc/shared/hooks/useAuth';

const NAV_LINKS = [
  { label: 'Apparel', href: '/?category=apparel' },
  { label: 'Drinkware', href: '/?category=drinkware' },
  { label: 'Home & D\u00e9cor', href: '/?category=home_decor' },
  { label: 'Accessories', href: '/?category=accessories' },
];

export function MerchHeader({ cartCount = 0 }: { cartCount?: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isLoading, actor, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [menuOpen]);

  const initial = actor?.full_name?.charAt(0)?.toUpperCase() ?? '?';

  async function handleSignOut() {
    setMenuOpen(false);
    await logout();
    router.push('/');
  }

  return (
    <header className="sticky top-0 z-40 border-b border-arc-border-1 bg-arc-bg-1/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center px-6 lg:px-8">
        {/* Brand — matches eagle-portal style exactly */}
        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <span className="text-lg font-bold tracking-tight text-[#f77f00] font-display">
            EAGLE
          </span>
          <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#f77f00] bg-[#f77f00]/10 rounded-full border border-[#d62828]">
            Merch Studio
          </span>
        </Link>

        {/* Desktop nav — centered */}
        <nav className="hidden md:flex items-center gap-1 flex-1 justify-center" aria-label="Main navigation">
          {NAV_LINKS.map((link) => {
            const active = pathname === link.href || (link.href !== '/' && pathname.startsWith(link.href));
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                  active
                    ? 'text-[#f77f00] bg-[#f77f00]/10'
                    : 'text-arc-text-3 hover:text-[#f77f00] hover:bg-arc-bg-3'
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Auth + Cart */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {/* Auth state */}
          {!isLoading && isAuthenticated ? (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="h-8 w-8 rounded-full flex items-center justify-center text-sm font-bold text-black bg-[#f77f00] hover:bg-[#f99d2a] transition-colors"
                aria-label="Account menu"
              >
                {initial}
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-xl border border-arc-border-1 bg-arc-bg-2 shadow-2xl py-1.5 z-50">
                  <Link
                    href="/account"
                    onClick={() => setMenuOpen(false)}
                    className="block px-4 py-2 text-sm text-arc-text-2 hover:text-[#f77f00] hover:bg-arc-bg-3 transition-colors"
                  >
                    Profile
                  </Link>
                  <Link
                    href="/account/orders"
                    onClick={() => setMenuOpen(false)}
                    className="block px-4 py-2 text-sm text-arc-text-2 hover:text-[#f77f00] hover:bg-arc-bg-3 transition-colors"
                  >
                    Orders
                  </Link>
                  <Link
                    href="/account/designs"
                    onClick={() => setMenuOpen(false)}
                    className="block px-4 py-2 text-sm text-arc-text-2 hover:text-[#f77f00] hover:bg-arc-bg-3 transition-colors"
                  >
                    Designs
                  </Link>
                  <hr className="my-1.5 border-arc-border-1" />
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="block w-full text-left px-4 py-2 text-sm text-red-400 hover:bg-arc-bg-3 transition-colors"
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : !isLoading ? (
            <Link
              href="/login"
              className="text-sm font-medium text-arc-text-2 hover:text-arc-text-1 transition-colors"
            >
              Sign In
            </Link>
          ) : null}

          {/* Cart icon */}
          <Link
            href="/cart"
            className="relative flex items-center gap-1.5 rounded-lg p-2 text-arc-text-2 hover:text-[#f77f00] hover:bg-arc-bg-3 transition-colors"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <path d="M16 10a4 4 0 01-8 0" />
            </svg>
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#f77f00] px-1 text-[10px] font-bold leading-none text-black">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
            <span className="sr-only">Cart ({cartCount} items)</span>
          </Link>
        </div>

        {/* Mobile hamburger */}
        <div className="flex md:hidden items-center gap-2">
          {/* Mobile cart */}
          <Link
            href="/cart"
            className="relative flex items-center rounded-lg p-2 text-arc-text-2 hover:text-[#f77f00] hover:bg-arc-bg-3 transition-colors"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" />
              <line x1="3" y1="6" x2="21" y2="6" />
              <path d="M16 10a4 4 0 01-8 0" />
            </svg>
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#f77f00] px-1 text-[10px] font-bold leading-none text-black">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
            <span className="sr-only">Cart ({cartCount} items)</span>
          </Link>

          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="flex p-2 rounded-lg text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-arc-border-1 bg-arc-bg-1">
          <nav className="flex flex-col px-6 py-3 gap-1" aria-label="Mobile navigation">
            {NAV_LINKS.map((link) => {
              const active = pathname === link.href || (link.href !== '/' && pathname.startsWith(link.href));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={`px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                    active
                      ? 'text-[#f77f00] bg-[#f77f00]/10'
                      : 'text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-3'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
            {!isLoading && !isAuthenticated && (
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="mt-2 flex items-center justify-center rounded-lg border border-arc-border-2 px-4 py-2.5 text-sm font-medium text-arc-text-2 hover:border-[#f77f00] hover:text-[#f77f00] transition-colors"
              >
                Sign In
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
