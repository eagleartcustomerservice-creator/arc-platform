'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_ITEMS = [
  { href: '/deals', label: 'Overview', icon: '📊' },
  { href: '/deals/catalog', label: 'Catalog', icon: '📦' },
  { href: '/deals/request', label: 'Request', icon: '📝' },
  { href: '/deals/my-deals', label: 'Deals', icon: '🤝' },
  { href: '/deals/contracts', label: 'Contracts', icon: '📁' },
  { href: '/deals/invoices', label: 'Invoices', icon: '📋' },
  { href: '/deals/usage', label: 'Usage Reports', icon: '📈' },
  { href: '/deals/compliance', label: 'Compliance', icon: '🛡' },
  { href: '/deals/teams', label: 'Teams', icon: '👥' },
  { href: '/deals/settings', label: 'Settings', icon: '⚙' },
];

export function LicensingNav() {
  const pathname = usePathname();

  return (
    <aside className="w-56 shrink-0 border-r border-arc-border-1 bg-arc-bg-1">
      {/* Hub header */}
      <div className="px-4 pt-6 pb-4">
        <div className="text-xs font-bold uppercase tracking-widest text-arc-purple-1">Licensing Hub</div>
        <div className="text-[11px] text-arc-text-3 mt-0.5">Rights &amp; Licensing Management</div>
      </div>

      {/* Nav links */}
      <nav className="px-2 pb-6 space-y-0.5">
        {NAV_ITEMS.map((item) => {
          const isActive = item.href === '/deals'
            ? pathname === '/deals'
            : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2 rounded-[var(--arc-radius-small)] text-sm transition-colors ${
                isActive
                  ? 'bg-arc-purple-1/10 text-arc-purple-1 font-semibold'
                  : 'text-arc-text-2 hover:bg-arc-bg-2 hover:text-arc-text-1'
              }`}
            >
              <span className="text-base leading-none">{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
