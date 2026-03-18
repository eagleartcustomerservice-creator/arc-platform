/**
 * Footer — Public-facing site footer for Chroma storefront
 *
 * 4-column link grid with branding at bottom.
 */

import Link from 'next/link';

const FOOTER_SECTIONS = [
  {
    heading: 'Services',
    links: [
      { href: '/services', label: 'Capture Services' },
      { href: '/pricing', label: 'Pricing' },
      { href: '/book', label: 'Book a Session' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { href: '/about', label: 'About Chroma' },
      { href: '/about#technology', label: 'Technology' },
      { href: '/about#partnerships', label: 'Partnerships' },
    ],
  },
  {
    heading: 'Support',
    links: [
      { href: '/support', label: 'FAQ' },
      { href: '/support#preparation', label: 'Session Prep' },
      { href: '/support#contact', label: 'Contact Us' },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { href: '/terms', label: 'Terms of Service' },
      { href: '/privacy', label: 'Privacy Policy' },
      { href: '/rights', label: 'Rights & Licensing' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="border-t border-arc-border-1 bg-arc-bg-1">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        {/* Link grid */}
        <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
          {FOOTER_SECTIONS.map((section) => (
            <div key={section.heading}>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">
                {section.heading}
              </h3>
              <ul className="mt-3 space-y-2">
                {section.links.map(({ href, label }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      className="text-sm text-arc-text-2 transition-colors hover:text-[#00b4d8]"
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
        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-arc-border-1 pt-8 sm:flex-row">
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold tracking-tight text-[#00b4d8] font-display">
              CHROMA
            </span>
            <span className="text-xs text-arc-text-3">by</span>
            <span className="text-sm font-semibold text-arc-gold-1 font-display">
              ARC
            </span>
          </div>
          <p className="text-xs text-arc-text-3">
            &copy; {new Date().getFullYear()} ARC Platform. All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
