'use client';

/**
 * Admin Sidebar Component
 *
 * Main navigation sidebar for admin portal
 */

import { usePathname } from 'next/navigation';
import Link from 'next/link';

interface NavItem {
  name: string;
  href: string;
  icon: string;
  badge?: number;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export function AdminSidebar() {
  const pathname = usePathname();

  const navigation: NavSection[] = [
    {
      title: 'Overview',
      items: [
        { name: 'Dashboard', href: '/', icon: '📊' },
        { name: 'Monitoring', href: '/monitoring', icon: '🔍' },
        { name: 'Health', href: '/health', icon: '💚' },
      ],
    },
    {
      title: 'Content',
      items: [
        { name: 'Masters', href: '/masters', icon: '🎨' },
        { name: 'Tokens', href: '/tokens', icon: '🎫' },
        { name: 'Certifications', href: '/certifications', icon: '✓' },
        { name: 'Content Mgmt', href: '/content', icon: '📝' },
      ],
    },
    {
      title: 'Users & Partners',
      items: [
        { name: 'Users', href: '/users', icon: '👥' },
        { name: 'Partners', href: '/partners', icon: '🤝' },
      ],
    },
    {
      title: 'Licensing & Rights',
      items: [
        { name: 'Contracts', href: '/contracts', icon: '📝' },
        { name: 'Asset Passports', href: '/asset-passports', icon: '🛂' },
      ],
    },
    {
      title: 'Operations',
      items: [
        { name: 'Orders', href: '/orders', icon: '📦' },
        { name: 'Capture', href: '/capture', icon: '📸' },
        { name: 'Financials', href: '/financials', icon: '💰' },
        { name: 'Blockchain', href: '/blockchain', icon: '⛓️' },
        { name: 'Tail Anchors', href: '/efos/anchors/tail', icon: '🌿' },
        { name: 'Ops Ledger Anchors', href: '/efos/ops/ledger/anchors', icon: '⚓' },
      ],
    },
    {
      title: 'EFOS Governance',
      items: [
        { name: 'Recommendations', href: '/efos/recommendations', icon: '💡' },
        { name: 'Change Requests', href: '/efos/change-requests', icon: '🔄' },
      ],
    },
    {
      title: 'Platform',
      items: [
        { name: 'Simulation', href: '/simulation', icon: '🧪' },
        { name: 'API Keys', href: '/api-keys', icon: '🔑' },
        { name: 'Settings', href: '/settings', icon: '⚙️' },
      ],
    },
  ];

  const isActive = (href: string) => {
    if (href === '/') {
      return pathname === '/';
    }
    return pathname.startsWith(href);
  };

  return (
    <div className="w-64 bg-arc-bg-1 text-white min-h-screen flex flex-col">
      {/* Logo */}
      <div className="p-6 border-b border-arc-border-2">
        <h1 className="text-2xl font-bold text-white">ARC Admin</h1>
        <p className="text-xs text-arc-text-3 mt-1">Platform Management</p>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-4">
        {navigation.map((section) => (
          <div key={section.title} className="mb-6">
            <h2 className="px-6 text-xs font-semibold text-arc-text-3 uppercase tracking-wider mb-2">
              {section.title}
            </h2>
            <ul className="space-y-1">
              {section.items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`flex items-center justify-between px-6 py-2 text-sm font-medium transition-colors ${
                      isActive(item.href)
                        ? 'bg-arc-bg-3 text-white border-l-4 border-arc-gold-1'
                        : 'text-arc-text-3 hover:bg-arc-bg-3 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center">
                      <span className="mr-3 text-lg">{item.icon}</span>
                      {item.name}
                    </div>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="bg-arc-danger text-white text-xs font-bold px-2 py-0.5 rounded-full">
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

      {/* Help */}
      <div className="px-4 pb-2">
        <a
          href="https://docs.arc.art/manual"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 px-3 py-2 text-sm font-medium text-arc-text-3 rounded hover:bg-arc-bg-3 hover:text-white transition-colors"
        >
          <span className="text-lg">📖</span>
          Platform Manual
        </a>
      </div>

      {/* Footer */}
      <div className="p-6 border-t border-arc-border-2">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-arc-bg-3 rounded-full flex items-center justify-center">
            <span className="text-lg">👤</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-white truncate">Admin User</p>
            <p className="text-xs text-arc-text-3">admin@arc.io</p>
          </div>
        </div>
      </div>
    </div>
  );
}
