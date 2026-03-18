'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LICENSING_NAV = [
  { href: '/licensing', label: 'Overview', icon: '📊' },
  { href: '/licensing/catalog', label: 'Catalog', icon: '📚' },
  { href: '/licensing/request', label: 'Request', icon: '📝' },
  { href: '/licensing/deals', label: 'Deals', icon: '🤝' },
  { href: '/licensing/contracts', label: 'Contracts', icon: '📄' },
  { href: '/licensing/invoices', label: 'Invoices', icon: '💳' },
  { href: '/licensing/usage-reports', label: 'Usage Reports', icon: '📈' },
  { href: '/licensing/compliance', label: 'Compliance', icon: '🛡' },
  { href: '/licensing/teams', label: 'Teams', icon: '👥' },
  { href: '/licensing/settings', label: 'Settings', icon: '⚙️' },
];

export default function LicensingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-[calc(100vh-4rem)]">
      {/* Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-arc-border-1 bg-arc-bg-1/50 py-6 px-4">
        <div className="mb-6">
          <p className="text-[10px] font-bold uppercase tracking-widest text-arc-gold-1 mb-1">Licensing Hub</p>
          <p className="text-xs text-arc-text-3">Rights & Licensing Management</p>
        </div>

        <nav className="flex flex-col gap-0.5" aria-label="Licensing navigation">
          {LICENSING_NAV.map(({ href, label, icon }) => {
            const isActive = pathname === href || (href !== '/licensing' && pathname?.startsWith(href));
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-2.5 px-3 py-2 text-sm rounded-[var(--arc-radius-button)] transition-all duration-[var(--arc-transition-fast)] ${
                  isActive
                    ? 'bg-arc-gold-1/10 text-arc-gold-1 font-semibold border border-arc-gold-border'
                    : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1 border border-transparent'
                }`}
              >
                <span className="text-sm">{icon}</span>
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto pt-6 border-t border-arc-border-1">
          <a
            href="/licensing/request"
            className="flex items-center justify-center gap-1.5 w-full px-4 py-2.5 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors shadow-[var(--arc-shadow-gold-glow)]"
          >
            + New Request
          </a>
        </div>
      </aside>

      {/* Mobile nav */}
      <div className="lg:hidden w-full">
        <div className="border-b border-arc-border-1 bg-arc-bg-1/50 px-4 py-2 overflow-x-auto">
          <nav className="flex gap-1 min-w-max" aria-label="Licensing navigation">
            {LICENSING_NAV.map(({ href, label, icon }) => {
              const isActive = pathname === href || (href !== '/licensing' && pathname?.startsWith(href));
              return (
                <Link
                  key={href}
                  href={href}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-full border transition-all whitespace-nowrap ${
                    isActive
                      ? 'border-arc-gold-1 text-arc-gold-1 bg-arc-gold-1/10'
                      : 'border-arc-border-1 text-arc-text-3 hover:border-arc-gold-border'
                  }`}
                >
                  <span>{icon}</span>
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="flex-1">
          {children}
        </div>
      </div>

      {/* Main content (desktop) */}
      <div className="hidden lg:block flex-1 overflow-y-auto">
        {children}
      </div>
    </div>
  );
}
