'use client';

/**
 * EagleNav — Role-scoped sidebar navigation for the EAGLE portal.
 *
 * Uses `useAuth()` to read the actor's capabilities and filters nav items
 * so that each section/link is only shown to actors who hold the required
 * capability.  While auth is loading a skeleton pulse is rendered so the
 * sidebar never flashes between empty → full.
 *
 * Capability hierarchy (subset of CAPABILITIES):
 *   cap:eagle.print_jobs.read    — view queues, QC, dashboard
 *   cap:eagle.print_jobs.manage  — billing, fulfillment, shipping, reports…
 *   cap:eagle.print_presets.admin — devices, tax rates, admin config
 */

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';

// ── Capability constants (mirrored from @arc/shared/auth/capabilities) ──────
//   We inline the string values so this client component has zero server deps.
const CAP_JOBS_READ     = 'cap:eagle.print_jobs.read';
const CAP_JOBS_MANAGE   = 'cap:eagle.print_jobs.manage';
const CAP_PRESETS_ADMIN = 'cap:eagle.print_presets.admin';
const CAP_LAB_QUEUE_READ = 'cap:lab.queue.read';
const CAP_LAB_QUEUE_UPDATE = 'cap:lab.queue.update';

// ── Nav schema ────────────────────────────────────────────────────────────────

interface NavItem {
  href: string;
  label: string;
  /** If set, item is only shown when actor.caps includes this value. */
  requiredCap?: string;
}

interface NavSection {
  heading: string;
  /** If set, the whole section is hidden unless actor has at least one item. */
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    heading: 'Production',
    items: [
      { href: '/print/submit', label: 'Aqueous / Solvent',   requiredCap: CAP_JOBS_MANAGE   },
      { href: '/sublimation/submit', label: 'Sublimation',  requiredCap: CAP_JOBS_MANAGE   },
      { href: '/print',      label: 'Production Monitor', requiredCap: CAP_JOBS_MANAGE   },
      { href: '/qc',         label: 'QC & Closeout',      requiredCap: CAP_JOBS_READ     },
      { href: '/devices',    label: 'Devices',             requiredCap: CAP_PRESETS_ADMIN },
      { href: '/fulfillment',label: 'Fulfillment & Shipping', requiredCap: CAP_JOBS_MANAGE   },
    ],
  },
  {
    heading: 'Business',
    items: [
      { href: '/dashboard',          label: 'Dashboard',           requiredCap: CAP_JOBS_READ     },
      { href: '/billing',            label: 'Invoices',            requiredCap: CAP_JOBS_MANAGE   },
      { href: '/estimates',          label: 'Estimates',           requiredCap: CAP_JOBS_MANAGE   },
      { href: '/recurring',          label: 'Recurring',           requiredCap: CAP_JOBS_MANAGE   },
      { href: '/credit-notes',       label: 'Credit Notes',        requiredCap: CAP_JOBS_MANAGE   },
      { href: '/customers',          label: 'Customers',           requiredCap: CAP_JOBS_MANAGE   },
      { href: '/tax-rates',          label: 'Tax Rates',           requiredCap: CAP_PRESETS_ADMIN },
      { href: '/expenses',           label: 'Expenses',            requiredCap: CAP_JOBS_MANAGE   },
      { href: '/expense-categories', label: 'Expense Categories',  requiredCap: CAP_PRESETS_ADMIN },
      { href: '/vendors',            label: 'Vendors',             requiredCap: CAP_JOBS_MANAGE   },
      { href: '/products',           label: 'Products & Services', requiredCap: CAP_JOBS_MANAGE   },
      { href: '/purchase-orders',    label: 'Purchase Orders',     requiredCap: CAP_JOBS_MANAGE   },
      { href: '/reports',            label: 'Reports',             requiredCap: CAP_JOBS_MANAGE   },
    ],
  },
];

// ── Skeleton placeholder ──────────────────────────────────────────────────────

function NavSkeleton() {
  return (
    <div className="flex-1 overflow-y-auto px-3 py-4" aria-hidden="true">
      {[6, 5].map((count, si) => (
        <div key={si} className="mb-5">
          {/* Section heading skeleton */}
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

// ── Main component ────────────────────────────────────────────────────────────

export function EagleNav() {
  const { actor, isLoading } = useAuth();
  const pathname = usePathname();

  if (isLoading) {
    return <NavSkeleton />;
  }

  const caps = new Set<string>(actor?.caps ?? []);

  // Backward-compatibility: older tokens may only include lab queue caps.
  if (caps.has(CAP_LAB_QUEUE_READ)) caps.add(CAP_JOBS_READ);
  if (caps.has(CAP_LAB_QUEUE_UPDATE)) caps.add(CAP_JOBS_MANAGE);

  const filteredSections = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter(
      (item) => !item.requiredCap || caps.has(item.requiredCap),
    ),
  })).filter((section) => section.items.length > 0);

  // Never render an empty nav. If auth/cap payload is incomplete, show full menu.
  const sectionsToRender = filteredSections.length > 0 ? filteredSections : NAV_SECTIONS;

  return (
    <nav
      className="flex-1 overflow-y-auto px-3 py-4"
      aria-label="Lab navigation"
    >
      {sectionsToRender.map((section) => (
        <div key={section.heading} className="mb-5">
          <h2 className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
            {section.heading}
          </h2>
          <ul role="list" className="space-y-0.5">
            {section.items.map(({ href, label }) => {
              // Only use prefix matching when no other nav item is a more specific match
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

export default EagleNav;
