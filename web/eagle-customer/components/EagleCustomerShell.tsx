'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CortexRailProvider, CortexRail, useCortexRail, CortexAvatar } from '@arc/shared/components/CortexRail';

/* ------------------------------------------------------------------ */
/*  Navigation                                                         */
/* ------------------------------------------------------------------ */

interface NavItem { href: string; label: string; badge?: string }
interface NavSection { heading: string; items: NavItem[] }

const NAV_SECTIONS: NavSection[] = [
  {
    heading: 'Overview',
    items: [
      { href: '/', label: 'Dashboard' },
      { href: '/assets', label: 'Asset Library' },
    ],
  },
  {
    heading: 'Print & Order',
    items: [
      { href: '/upload', label: 'Upload Files' },
      { href: '/build', label: 'Build Print' },
      { href: '/proofs', label: 'Proof Approval' },
      { href: '/checkout', label: 'Checkout' },
      { href: '/orders', label: 'Orders' },
      { href: '/tracking', label: 'Track Shipment' },
    ],
  },
  {
    heading: 'Projects & Quotes',
    items: [
      { href: '/quotes/new', label: 'Request Quote' },
      { href: '/quotes', label: 'Quotes' },
      { href: '/projects', label: 'Projects' },
      { href: '/invoices', label: 'Invoices & POs' },
      { href: '/reorder', label: 'Reorder' },
    ],
  },
  {
    heading: 'Account',
    items: [
      { href: '/account', label: 'Settings' },
      { href: '/account/team', label: 'Team' },
    ],
  },
];

/* ------------------------------------------------------------------ */
/*  Cortex button                                                      */
/* ------------------------------------------------------------------ */

function CortexButton() {
  const { toggle } = useCortexRail();
  return (
    <button
      onClick={toggle}
      className="p-1.5 rounded-[var(--arc-radius-button)] text-arc-text-3 hover:text-arc-gold-1 hover:bg-arc-gold-dim transition-colors"
      aria-label="Toggle Cortex"
      title="Cortex (⌘⇧K)"
    >
      <CortexAvatar size={22} />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/*  Shell                                                              */
/* ------------------------------------------------------------------ */

export function EagleCustomerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Login page gets bare children
  if (pathname === '/login' || pathname.startsWith('/login/')) {
    return <>{children}</>;
  }

  return (
    <CortexRailProvider scope="eagle">
      <div className="flex h-screen overflow-hidden cortex-content-offset">
        {/* ── Sidebar ─────────────────────────────────────── */}
        <aside className="hidden lg:flex lg:flex-col w-56 shrink-0 border-r border-arc-border-1 bg-arc-bg-1 overflow-y-auto">
          {/* Brand */}
          <div className="flex items-center gap-2.5 h-[var(--arc-topbar-height)] px-5 border-b border-arc-border-1">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="text-lg font-bold tracking-tight text-[#f77f00] font-display">
                EAGLE
              </span>
              <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#f77f00] bg-[#f77f00]/10 rounded-[var(--arc-radius-pill)] border border-[#d62828]">
                Fulfillment
              </span>
            </Link>
          </div>

          {/* Nav sections */}
          <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Customer navigation">
            {NAV_SECTIONS.map((section) => (
              <div key={section.heading} className="mb-5">
                <h2 className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
                  {section.heading}
                </h2>
                <ul role="list" className="space-y-0.5">
                  {section.items.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="flex items-center justify-between rounded-[var(--arc-radius-button)] px-3 py-2 text-sm font-medium text-arc-text-2 transition-[color,background-color] duration-[var(--arc-transition-fast)] hover:bg-arc-bg-3 hover:text-arc-text-1 focus-visible:outline-offset-[-2px]"
                      >
                        <span>{item.label}</span>
                        {item.badge && (
                          <span className="text-[10px] bg-[#f77f00]/20 text-[#f77f00] px-1.5 py-0.5 rounded-full font-medium">
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>

          {/* Footer */}
          <div className="px-5 pb-4">
            <p className="text-[10px] text-arc-text-3 tracking-wide">
              Fine Art Print Portal
            </p>
          </div>
        </aside>

        {/* ── Main content area ─────────────────────────────── */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header className="sticky top-0 z-30 flex items-center justify-between h-[var(--arc-topbar-height)] px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] border-b border-arc-border-1 bg-arc-bg-1/70 backdrop-blur-xl supports-[backdrop-filter]:bg-arc-bg-1/60">
            <div className="flex items-center gap-3 shrink-0">
              <p className="text-sm font-medium text-arc-text-3 tracking-wide">
                Customer Portal
              </p>
              <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
              <span
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-arc-border-2 bg-arc-bg-2 text-xs font-semibold text-arc-text-2"
                aria-label="User avatar"
              >
                U
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs text-arc-text-3">My Account</span>
              <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
              <CortexButton />
            </div>
          </header>

          {/* Mobile nav fallback */}
          <div className="lg:hidden border-b border-arc-border-1 bg-arc-bg-1/80">
            <details>
              <summary className="cursor-pointer list-none px-[var(--arc-page-x)] py-3 text-sm font-medium text-arc-text-2 select-none">
                Navigation
              </summary>
              <div className="border-t border-arc-border-1 max-h-[50vh] overflow-y-auto px-3 py-2">
                {NAV_SECTIONS.map((section) => (
                  <div key={section.heading} className="mb-3">
                    <h2 className="mb-1 px-3 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
                      {section.heading}
                    </h2>
                    <ul role="list" className="space-y-0.5">
                      {section.items.map((item) => (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            className="block rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1"
                          >
                            {item.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          </div>

          <div className="flex-1 overflow-y-auto">
            <main id="main-content" className="px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-6">
              {children}
            </main>
          </div>
        </div>
      </div>

      <CortexRail />
    </CortexRailProvider>
  );
}
