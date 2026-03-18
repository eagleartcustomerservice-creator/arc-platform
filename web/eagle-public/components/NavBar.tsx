'use client';

/**
 * NavBar — Public-facing top navigation for Eagle storefront
 *
 * Matches Chroma design: sticky, backdrop-blur, h-14, rounded-lg links.
 */

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_LINKS = [
  { href: '/services', label: 'Services' },
  { href: '/order', label: 'Order' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/materials', label: 'Materials' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
];

export function NavBar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-arc-border-1 bg-arc-bg-1/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6 lg:px-8">
        {/* Brand */}
        <Link href="/" className="flex items-center gap-2.5">
          <span className="text-lg font-bold tracking-tight text-[#f77f00] font-display">
            EAGLE
          </span>
          <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#f77f00] bg-[#f77f00]/10 rounded-full border border-[#d62828]">
            Print Studio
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
                className={`px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                  active
                    ? 'text-[#f77f00] bg-[#f77f00]/10'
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
            href="/contact"
            className="text-sm font-medium text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            Get a Quote
          </Link>
          <Link
            href="/order"
            className="inline-flex items-center gap-2 rounded-lg bg-[#f77f00] hover:bg-[#f99d2a] px-4 py-2 text-sm font-medium text-black transition-colors"
          >
            Start an Order
          </Link>
        </div>

        {/* Mobile hamburger */}
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          className="flex md:hidden p-2 rounded-lg text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-3 transition-colors"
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

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-arc-border-1 bg-arc-bg-1">
          <nav className="flex flex-col px-6 py-3 gap-1" aria-label="Mobile navigation">
            {NAV_LINKS.map(({ href, label }) => {
              const active = pathname === href || pathname.startsWith(href + '/');
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => setMobileOpen(false)}
                  className={`px-3 py-2.5 text-sm font-medium rounded-lg transition-colors ${
                    active
                      ? 'text-[#f77f00] bg-[#f77f00]/10'
                      : 'text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-3'
                  }`}
                >
                  {label}
                </Link>
              );
            })}
            <Link
              href="/order"
              onClick={() => setMobileOpen(false)}
              className="mt-2 flex items-center justify-center rounded-lg bg-[#f77f00] hover:bg-[#f99d2a] px-4 py-2.5 text-sm font-medium text-black transition-colors"
            >
              Start an Order
            </Link>
          </nav>
        </div>
      )}
    </header>
  );
}
