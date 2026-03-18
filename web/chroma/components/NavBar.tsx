'use client';

/**
 * NavBar — Public-facing top navigation for Chroma storefront
 *
 * Sticky top bar with logo, nav links, and CTA.
 * Mobile-responsive hamburger menu.
 */

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_LINKS = [
  { href: '/services', label: 'Services' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/about', label: 'About' },
  { href: '/support', label: 'Support' },
];

export function NavBar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-arc-border-1 bg-arc-bg-1/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2.5 group">
          <span className="text-xl font-bold tracking-tight text-[#00b4d8] font-display transition-colors group-hover:text-[#0096b7]">
            CHROMA
          </span>
          <span className="hidden sm:inline-flex items-center rounded-[var(--arc-radius-pill)] border border-[#0077b6]/40 bg-[#00b4d8]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#00b4d8]">
            Studio
          </span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
          {NAV_LINKS.map(({ href, label }) => {
            const active = pathname === href || pathname.startsWith(href + '/');
            return (
              <Link
                key={href}
                href={href}
                className={`px-3 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] transition-colors ${
                  active
                    ? 'text-[#00b4d8] bg-[#00b4d8]/10'
                    : 'text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-3'
                }`}
              >
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Desktop CTA */}
        <div className="hidden md:flex items-center gap-3">
          <Link
            href="/book"
            className="inline-flex items-center gap-2 rounded-[var(--arc-radius-button)] bg-gradient-to-r from-[#00b4d8] to-[#0077b6] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:from-[#0096b7] hover:to-[#006399] hover:shadow-md"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            Book a Session
          </Link>
        </div>

        {/* Mobile hamburger */}
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="md:hidden p-2 rounded-[var(--arc-radius-button)] text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
          aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? (
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          ) : (
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          )}
        </button>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-arc-border-1 bg-arc-bg-1">
          <nav className="flex flex-col px-4 py-3 gap-1" aria-label="Mobile navigation">
            {NAV_LINKS.map(({ href, label }) => {
              const active = pathname === href || pathname.startsWith(href + '/');
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMobileOpen(false)}
                  className={`px-3 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] transition-colors ${
                    active
                      ? 'text-[#00b4d8] bg-[#00b4d8]/10'
                      : 'text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-3'
                  }`}
                >
                  {label}
                </Link>
              );
            })}
            <Link
              href="/book"
              onClick={() => setMobileOpen(false)}
              className="mt-2 flex items-center justify-center gap-2 rounded-[var(--arc-radius-button)] bg-gradient-to-r from-[#00b4d8] to-[#0077b6] px-4 py-2.5 text-sm font-semibold text-white transition-all hover:from-[#0096b7] hover:to-[#006399]"
            >
              Book a Session
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
