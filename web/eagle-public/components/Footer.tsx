/**
 * Footer — Site footer matching Chroma design system
 */

import Link from 'next/link';

const FOOTER_SECTIONS = [
  {
    heading: 'Services',
    links: [
      { href: '/services#giclee', label: 'Print on Demand' },
      { href: '/services#commercial', label: 'Commercial Fulfillment' },
      { href: '/services#large-format', label: 'Large Format' },
      { href: '/services#rigid', label: 'Custom Substrates' },
    ],
  },
  {
    heading: 'Pricing & Materials',
    links: [
      { href: '/pricing', label: 'Pricing' },
      { href: '/materials#papers', label: 'Fine Art Papers' },
      { href: '/materials#canvas', label: 'Canvas' },
      { href: '/materials#rigid', label: 'Rigid Substrates' },
      { href: '/materials#equipment', label: 'Equipment' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { href: '/about', label: 'About Eagle' },
      { href: '/about#facility', label: 'Our Facility' },
      { href: '/about#certifications', label: 'Certifications' },
      { href: '/contact', label: 'Contact Us' },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { href: '/terms', label: 'Terms of Service' },
      { href: '/privacy', label: 'Privacy Policy' },
      { href: '/shipping-policy', label: 'Shipping Policy' },
      { href: '/returns', label: 'Returns & Quality' },
    ],
  },
];

export function Footer() {
  return (
    <footer className="border-t border-arc-border-1 bg-arc-bg-1">
      <div className="mx-auto max-w-7xl px-6 py-12 lg:px-8">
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
                      className="text-sm text-arc-text-2 transition-colors hover:text-[#f77f00]"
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
            <img src="/eagle-logo.png" alt="" aria-hidden="true" className="h-6 w-6 object-contain" />
            <span className="text-lg font-bold tracking-tight text-[#f77f00] font-display">
              EAGLE
            </span>
            <span className="text-xs text-arc-text-3">by</span>
            <span className="text-sm font-semibold text-[#8B5CF6] font-display">
              ARC
            </span>
          </div>
          <p className="text-xs text-arc-text-3">
            &copy; {new Date().getFullYear()} ARC Platform. All rights reserved.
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
