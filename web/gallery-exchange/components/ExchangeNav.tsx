'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';

const CAP_FRACTIONAL_READ = 'cap:ops.fractional.read';
const CAP_FRACTIONAL_CREATE = 'cap:ops.fractional.create';
const CAP_FRACTIONAL_GOVERNANCE = 'cap:ops.fractional.governance';
const CAP_MARKET_READ = 'cap:ops.secondary_market.read';
const CAP_MARKET_CREATE = 'cap:ops.secondary_market.create';

interface NavItem {
  href: string;
  label: string;
  requiredCap?: string;
}

interface NavSection {
  heading: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    heading: 'Market',
    items: [
      { href: '/',          label: 'Overview',   requiredCap: CAP_FRACTIONAL_READ },
      { href: '/discover',  label: 'Discover',   requiredCap: CAP_FRACTIONAL_READ },
      { href: '/analytics', label: 'Analytics',  requiredCap: CAP_MARKET_READ },
    ],
  },
  {
    heading: 'Trading',
    items: [
      { href: '/trade',  label: 'Trade',         requiredCap: CAP_MARKET_CREATE },
      { href: '/orders', label: 'My Orders',     requiredCap: CAP_MARKET_READ },
      { href: '/trades', label: 'Trade History',  requiredCap: CAP_MARKET_READ },
    ],
  },
  {
    heading: 'Portfolio',
    items: [
      { href: '/portfolio', label: 'Holdings',   requiredCap: CAP_FRACTIONAL_READ },
      { href: '/dividends', label: 'Dividends',  requiredCap: CAP_FRACTIONAL_READ },
    ],
  },
  {
    heading: 'Governance',
    items: [
      { href: '/governance', label: 'Proposals', requiredCap: CAP_FRACTIONAL_GOVERNANCE },
    ],
  },
];

function NavSkeleton() {
  return (
    <div className="flex-1 overflow-y-auto px-3 py-4" aria-hidden="true">
      {[3, 3, 2, 1].map((count, si) => (
        <div key={si} className="mb-5">
          <div className="mb-1.5 mx-3 h-2.5 w-16 rounded bg-arc-bg-3 animate-pulse" />
          <ul className="space-y-0.5">
            {Array.from({ length: count }).map((_, i) => (
              <li key={i} className="px-3 py-2">
                <div
                  className="h-4 rounded bg-arc-bg-3 animate-pulse"
                  style={{ width: `${55 + (i * 13) % 35}%` }}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function ExchangeNav() {
  const { actor, isLoading } = useAuth();
  const pathname = usePathname();

  if (isLoading) {
    return <NavSkeleton />;
  }

  const caps = new Set<string>(actor?.caps ?? []);

  const filteredSections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter(
      (item) => !item.requiredCap || caps.has(item.requiredCap),
    ),
  })).filter((section) => section.items.length > 0);

  const sectionsToRender = filteredSections.length > 0 ? filteredSections : NAV_SECTIONS;

  return (
    <nav
      className="flex-1 overflow-y-auto px-3 py-4"
      aria-label="Exchange navigation"
    >
      {sectionsToRender.map((section) => (
        <div key={section.heading} className="mb-5">
          <h2 className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
            {section.heading}
          </h2>
          <ul role="list" className="space-y-0.5">
            {section.items.map(({ href, label }) => {
              const hasMoreSpecificSibling = section.items.some(
                (other) => other.href !== href && other.href.startsWith(href + '/'),
              );
              const isActive = hasMoreSpecificSibling
                ? pathname === href
                : pathname === href || (href !== '/' && pathname.startsWith(href + '/'));
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={isActive ? 'page' : undefined}
                    className={[
                      'block rounded-[var(--arc-radius-button)] px-3 py-2',
                      'text-sm font-medium transition-[color,background-color]',
                      'duration-[var(--arc-transition-fast)]',
                      'focus-visible:outline-offset-[-2px]',
                      isActive
                        ? 'bg-arc-bg-3 text-arc-text-1'
                        : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1',
                    ].join(' ')}
                  >
                    {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export default ExchangeNav;
