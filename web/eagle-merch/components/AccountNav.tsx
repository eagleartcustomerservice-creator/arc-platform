'use client';

import Link from 'next/link';

type Tab = 'profile' | 'orders' | 'quotes' | 'designs' | 'settings';

const TABS: { key: Tab; label: string; href: string }[] = [
  { key: 'profile', label: 'Profile', href: '/account' },
  { key: 'orders', label: 'Orders', href: '/account/orders' },
  { key: 'quotes', label: 'Quotes', href: '/account/quotes' },
  { key: 'designs', label: 'Designs', href: '/account/designs' },
  { key: 'settings', label: 'Settings', href: '/account/settings' },
];

export function AccountNav({ activeTab }: { activeTab: Tab }) {
  return (
    <nav className="flex gap-6 border-b border-arc-border-1 mb-8">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          className={`pb-3 px-1 text-sm font-medium transition-colors ${
            activeTab === tab.key
              ? 'border-b-2 border-[#f77f00] text-[#f77f00]'
              : 'text-arc-text-3 hover:text-arc-text-2'
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
