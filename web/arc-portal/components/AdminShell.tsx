'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { GlobalSearch } from './GlobalSearch';
import { NotificationCenter } from './NotificationCenter';
import { CollaborationPresence } from './CollaborationPresence';
import { LiveCursors } from './LiveCursors';
import { CortexRailProvider, CortexRail, useCortexRail, CortexAvatar } from '@arc/shared/components/CortexRail';

/* ── Nav structure ─────────────────────────────────────────── */

interface NavItem { href: string; label: string }
interface NavSection { heading: string; items: NavItem[] }

const NAV_SECTIONS: NavSection[] = [
  {
    heading: 'Operations',
    items: [
      { href: '/', label: 'Dashboard' },
      { href: '/capture', label: 'Capture Sessions' },
      { href: '/masters', label: 'Master Assets' },
      { href: '/orders', label: 'Orders' },
      { href: '/partners', label: 'Partners' },
      { href: '/monitoring', label: 'Monitoring' },
    ],
  },
  {
    heading: 'Verification',
    items: [
      { href: '/certifications', label: 'Certifications' },
      { href: '/tokens', label: 'Tokens & Editions' },
      { href: '/blockchain', label: 'Blockchain' },
      { href: '/content', label: 'Content Review' },
    ],
  },
  {
    heading: 'Licensing & Rights',
    items: [
      { href: '/contracts', label: 'Contracts' },
      { href: '/asset-passports', label: 'Asset Passports' },
    ],
  },
  {
    heading: 'Market Infrastructure',
    items: [
      { href: '/marketplace', label: 'Secondary Marketplace' },
      { href: '/fractional-ownership', label: 'Fractional Ownership' },
      { href: '/governance', label: 'DAO Governance' },
      { href: '/exhibition-loans', label: 'Exhibition Loans' },
      { href: '/fraud-detection', label: 'Fraud Detection' },
      { href: '/chain-registry', label: 'Chain Registry' },
    ],
  },
  {
    heading: 'EFOS & CMS',
    items: [
      { href: '/efos-print', label: 'EFOS Print' },
      { href: '/efos/anchors', label: 'Anchor Jobs' },
      { href: '/efos/anchors/tail', label: 'Tail Batches' },
      { href: '/efos/ops/ledger/anchors', label: 'Ops Ledger Anchors' },
      { href: '/efos/change-requests', label: 'Change Requests' },
      { href: '/efos/recommendations', label: 'Recommendations' },
      { href: '/efos/derivatives', label: 'Derivatives' },
      { href: '/efos/print-jobs', label: 'Print Jobs' },
      { href: '/efos/incidents', label: 'SLA Incidents' },
      { href: '/efos/fx-health', label: 'FX Health' },
      { href: '/efos/anchor-cost', label: 'Anchor Cost' },
      { href: '/efos/anchoring-kpis', label: 'Anchoring KPIs' },
      { href: '/efos/epis/recommendations', label: 'EPIS Recommendations' },
      { href: '/admin/efos/rip/channelsets', label: 'ChannelSets' },
      { href: '/admin/efos/color/icc-profiles', label: 'ICC Profiles' },
      { href: '/admin/efos/color/pipelines', label: 'Color Pipelines' },
      { href: '/admin/efos/color/policies', label: 'Color Policies' },
      { href: '/admin/efos/color/drift', label: 'Color Drift' },
      { href: '/admin/efos/color/qa', label: 'Color QA' },
      { href: '/admin/efos/color/transform-specs', label: 'Transform Specs' },
      { href: '/admin/cms/sessions', label: 'CMS Sessions' },
    ],
  },
  {
    heading: 'Business',
    items: [
      { href: '/dashboard', label: 'Dashboard' },
      { href: '/billing', label: 'Invoices' },
      { href: '/estimates', label: 'Estimates' },
      { href: '/recurring', label: 'Recurring' },
      { href: '/credit-notes', label: 'Credit Notes' },
      { href: '/customers', label: 'Customers' },
      { href: '/tax-rates', label: 'Tax Rates' },
      { href: '/expenses', label: 'Expenses' },
      { href: '/expense-categories', label: 'Expense Categories' },
      { href: '/vendors', label: 'Vendors' },
      { href: '/products', label: 'Products & Services' },
      { href: '/purchase-orders', label: 'Purchase Orders' },
      { href: '/reports', label: 'Reports' },
    ],
  },
  {
    heading: 'Intelligence',
    items: [
      { href: '/analytics', label: 'Analytics' },
      { href: '/financials', label: 'Financials' },
      { href: '/performance', label: 'Performance' },
      { href: '/simulation', label: 'Simulation' },
      { href: '/workflows', label: 'Workflows' },
      { href: '/collaboration', label: 'Collaboration' },
    ],
  },
  {
    heading: 'Access',
    items: [
      { href: '/users', label: 'Users' },
      { href: '/api-keys', label: 'API Keys' },
      { href: '/developer', label: 'Developer' },
    ],
  },
  {
    heading: 'System',
    items: [
      { href: '/health', label: 'System Health' },
      { href: '/health/monitoring', label: 'Health Monitoring' },
      { href: '/audit', label: 'Audit Log' },
      { href: '/settings', label: 'Settings' },
    ],
  },
];

/** Routes that render their own full-page layout (no sidebar/header). */
const PUBLIC_ROUTES: string[] = ['/login'];

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(r + '/'));
}

function CortexTopBarButton() {
  const { toggle } = useCortexRail();
  return (
    <div className="flex items-center gap-3 shrink-0">
      <CollaborationPresence />
      <button
        onClick={toggle}
        className="p-1.5 rounded-[var(--arc-radius-button)] text-arc-text-3 hover:text-arc-gold-1 hover:bg-arc-gold-dim transition-colors"
        aria-label="Toggle Cortex"
        title="Cortex (⌘⇧K)"
      >
        <CortexAvatar size={22} />
      </button>
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout, isAuthenticated, isLoading } = useAuth();

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  // Redirect unauthenticated users to login
  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicRoute(pathname)) {
      router.replace('/login');
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  // Public routes get bare children (login page)
  if (isPublicRoute(pathname)) {
    return <>{children}</>;
  }

  // Still loading auth or not authenticated — show nothing while redirecting
  if (isLoading || !isAuthenticated) {
    return null;
  }

  // Authenticated — full shell
  return (
    <CortexRailProvider scope="admin">
      <div className="flex h-screen overflow-hidden cortex-content-offset">
        {/* ── Left-rail sidebar ────────────────────────── */}
        <aside className="hidden lg:flex lg:flex-col w-56 shrink-0 border-r border-arc-border-1 bg-arc-bg-1">
          <div className="flex h-[var(--arc-topbar-height)] shrink-0 items-center gap-2.5 border-b border-arc-border-1 px-6">
            <span className="text-lg font-bold tracking-tight text-[#b17ce3] font-display">ARC</span>
            <span className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-[#9d4edd] bg-[#b17ce3]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#b17ce3]">
              Platform
            </span>
          </div>
          <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Admin navigation">
            {NAV_SECTIONS.map((section) => (
              <div key={section.heading} className="mb-5">
                <h2 className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
                  {section.heading}
                </h2>
                <ul role="list" className="space-y-1">
                  {section.items.map(({ href, label }) => (
                    <li key={href}>
                      <Link
                        href={href}
                        className="block rounded-[var(--arc-radius-button)] px-3 py-2.5 text-sm font-medium text-arc-text-2 transition-[color,background-color] duration-[var(--arc-transition-fast)] hover:bg-arc-bg-3 hover:text-arc-text-1 focus-visible:outline-offset-[-2px]"
                      >
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <div className="shrink-0 border-t border-arc-border-1 px-4 py-3">
            <p className="text-[11px] text-arc-text-3">ARC Platform v1.2</p>
          </div>
        </aside>

        {/* ── Main column ──────────────────────────────── */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <header className="sticky top-0 z-20 flex h-[var(--arc-topbar-height)] items-center border-b border-arc-border-1 bg-arc-bg-1/80 px-[var(--arc-page-x)] backdrop-blur-xl lg:px-[var(--arc-page-x-lg)]">
            <div className="flex items-center gap-3 shrink-0">
              <p className="text-sm font-medium text-arc-text-3" aria-label="Current section">Control Tower</p>
              <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-arc-border-2 bg-arc-bg-2 text-xs font-semibold text-arc-text-2" aria-label="Admin avatar">A</span>
              <span className="text-xs text-arc-text-3">Admin</span>
              <span className="h-4 w-px bg-arc-border-2" aria-hidden="true" />
              <button
                onClick={handleSignOut}
                className="text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
              >
                Sign Out
              </button>
            </div>
            <div className="flex flex-1 items-center justify-center gap-3">
              <GlobalSearch />
              <NotificationCenter />
            </div>
            <CortexTopBarButton />
          </header>
          <div className="flex-1 overflow-y-auto">
            <main id="main-content" className="px-[var(--arc-page-x)] py-[var(--arc-section-gap)] lg:px-[var(--arc-page-x-lg)]">
              {children}
            </main>
          </div>
        </div>
      </div>
      <CortexRail />
      <LiveCursors />
    </CortexRailProvider>
  );
}
