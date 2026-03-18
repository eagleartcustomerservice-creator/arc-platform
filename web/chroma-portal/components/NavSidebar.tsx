import Link from 'next/link';

interface NavItem {
  href: string;
  label: string;
}

interface NavSection {
  heading: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    heading: 'Capture',
    items: [
      { href: '/', label: 'Dashboard' },
      { href: '/capture', label: 'Sessions' },
      { href: '/capture/new', label: 'Create Asset' },
      { href: '/studio/demo', label: 'Master Studio' },
      { href: '/quality', label: 'Quality Queue' },
    ],
  },
  {
    heading: 'Booking',
    items: [
      { href: '/book', label: 'Book Session' },
      { href: '/bookings', label: 'Bookings' },
      { href: '/availability', label: 'Availability' },
    ],
  },
  {
    heading: 'Asset Ops',
    items: [
      { href: '/masters', label: 'Masters' },
      { href: '/certifications', label: 'Certifications' },
      { href: '/content', label: 'Content Review' },
    ],
  },
  {
    heading: 'Operations',
    items: [
      { href: '/orders', label: 'Orders' },
      { href: '/partners', label: 'Partners' },
      { href: '/tokens', label: 'Tokens' },
      { href: '/blockchain', label: 'Blockchain' },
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
];

export function NavSidebar() {
  return (
    <aside
      className="hidden lg:flex lg:flex-col w-56 shrink-0 border-r border-arc-border-1 bg-arc-bg-1"
    >
      {/* Logo + identity badge */}
      <div className="flex h-[var(--arc-topbar-height)] shrink-0 items-center gap-2.5 border-b border-arc-border-1 px-6">
        <span className="text-lg font-bold tracking-tight text-[#00b4d8] font-display">
          CHROMA
        </span>
        <span
          className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-[#0077b6] bg-[#00b4d8]/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-[#00b4d8]"
        >
          Capture
        </span>
      </div>

      {/* Navigation */}
      <nav
        className="flex-1 overflow-y-auto px-3 py-4"
        aria-label="Admin navigation"
      >
        {NAV_SECTIONS.map((section) => (
          <div key={section.heading} className="mb-5">
            <h2 className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
              {section.heading}
            </h2>
            <ul role="list" className="space-y-0.5">
              {section.items.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className="block rounded-[var(--arc-radius-button)] px-3 py-2 text-sm font-medium text-arc-text-2 transition-[color,background-color] duration-[var(--arc-transition-fast)] hover:bg-arc-bg-3 hover:text-arc-text-1 focus-visible:outline-offset-[-2px]"
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {/* Sidebar footer */}
      <div className="shrink-0 border-t border-arc-border-1 px-4 py-3">
        <p className="text-[11px] text-arc-text-3">
          ARC Platform v1.2
        </p>
      </div>
    </aside>
  );
}
