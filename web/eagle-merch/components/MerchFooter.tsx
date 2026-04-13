'use client';

import Link from 'next/link';

const FOOTER_SECTIONS = [
  {
    heading: 'Services',
    links: [
      { href: '/', label: 'Browse Products' },
      { href: '/#products', label: 'Design Studio' },
      { href: '/templates', label: 'Templates' },
    ],
  },
  {
    heading: 'Account',
    links: [
      { href: '/login', label: 'Sign In' },
      { href: '/account/orders', label: 'My Orders' },
      { href: '/account/designs', label: 'My Designs' },
      { href: '/contact', label: 'Request a Quote' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { href: '/about', label: 'About Eagle' },
      { href: '/contact', label: 'Contact' },
      { href: '/careers', label: 'Careers' },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { href: '/terms', label: 'Terms of Service' },
      { href: '/privacy', label: 'Privacy Policy' },
      { href: '/cookies', label: 'Cookie Policy' },
    ],
  },
];

export function MerchFooter() {
  return (
    <footer className="border-t border-arc-border-1 bg-arc-bg-1">
      <div className="mx-auto max-w-7xl px-6 py-12 lg:px-8">
        {/* Link grid */}
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          {FOOTER_SECTIONS.map((section) => (
            <div key={section.heading}>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-2 mb-3">
                {section.heading}
              </h3>
              <ul className="space-y-2">
                {section.links.map(({ href, label }) => (
                  <li key={`${href}-${label}`}>
                    <Link
                      href={href}
                      className="text-sm text-arc-text-3 transition-colors hover:text-[#f77f00]"
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {/* Bottom bar */}
        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-arc-border-1 pt-6 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <span
              className="text-lg font-bold tracking-tight text-[#f77f00]"
              style={{ fontFamily: 'Inter Tight, sans-serif' }}
            >
              EAGLE
            </span>
            <span className="inline-flex items-center rounded-full border border-[#f77f00]/20 bg-[#f77f00]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#f77f00]">
              Merch Studio
            </span>
          </div>
          <p className="text-xs text-arc-text-3">
            &copy; {new Date().getFullYear()} Eagle Fine Art. All rights reserved.
          </p>
          <div className="flex items-center gap-1.5 text-xs text-arc-text-3">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            All systems operational
          </div>
        </div>
      </div>
    </footer>
  );
}
