'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { PublicHeader } from './PublicHeader';

// ---------------------------------------------------------------------------
// Route classification
// ---------------------------------------------------------------------------

const AUTHENTICATED_ROUTES = ['/webhooks/manage'];
const PUBLIC_ROUTES = ['/', '/docs', '/api-reference', '/sdks', '/webhooks', '/status', '/pricing', '/login'];

function isPublicRoute(pathname: string): boolean {
  if (AUTHENTICATED_ROUTES.some(r => pathname === r || pathname.startsWith(r + '/'))) return false;
  return PUBLIC_ROUTES.some(r => pathname === r || pathname.startsWith(r + '/'));
}

// ---------------------------------------------------------------------------
// SVG Icons (Lucide-style, stroke-based)
// ---------------------------------------------------------------------------

function GridIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

function ChartIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 20V10M12 20V4M6 20v-6" />
    </svg>
  );
}

function KeyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
    </svg>
  );
}

function WebhookIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 16.98h-5.99c-1.1 0-1.95.68-2.95 1.76M2 12h4m0 0a4 4 0 1 1 4-4M6 12a4 4 0 1 0 4 4m8-8a4 4 0 1 1-4 4m4-4a4 4 0 1 0-4-4" />
    </svg>
  );
}

function CreditCardIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="1" y="4" width="22" height="16" rx="2" />
      <line x1="1" y1="10" x2="23" y2="10" />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5A2.5 2.5 0 0 0 6.5 22H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z" />
    </svg>
  );
}

function PackageIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16.5 9.4l-9-5.19M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12" />
    </svg>
  );
}

function FileTextIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
    </svg>
  );
}

function MessageIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  );
}

function ActivityIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function LogOutIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
    </svg>
  );
}

const ICON_COMPONENTS: Record<string, () => React.JSX.Element> = {
  grid: GridIcon,
  chart: ChartIcon,
  key: KeyIcon,
  webhook: WebhookIcon,
  'credit-card': CreditCardIcon,
  book: BookIcon,
  package: PackageIcon,
  'file-text': FileTextIcon,
  'message-circle': MessageIcon,
  activity: ActivityIcon,
  settings: SettingsIcon,
};

function Icon({ name }: { name: string }) {
  const Component = ICON_COMPONENTS[name];
  if (!Component) return null;
  return <Component />;
}

// ---------------------------------------------------------------------------
// Sidebar navigation structure
// ---------------------------------------------------------------------------

interface NavItem {
  label: string;
  href: string;
  icon: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const SIDEBAR_NAV: NavGroup[] = [
  {
    title: 'Dashboard',
    items: [
      { label: 'Overview', href: '/dashboard', icon: 'grid' },
      { label: 'Usage & Analytics', href: '/dashboard/analytics', icon: 'chart' },
    ],
  },
  {
    title: 'Manage',
    items: [
      { label: 'API Keys', href: '/keys', icon: 'key' },
      { label: 'Webhooks', href: '/webhooks/manage', icon: 'webhook' },
      { label: 'Subscription & Billing', href: '/subscription', icon: 'credit-card' },
    ],
  },
  {
    title: 'Reference',
    items: [
      { label: 'API Docs', href: '/api-reference', icon: 'book' },
      { label: 'SDKs', href: '/sdks', icon: 'package' },
      { label: 'Guides', href: '/docs', icon: 'file-text' },
    ],
  },
  {
    title: 'Support',
    items: [
      { label: 'Tickets', href: '/support', icon: 'message-circle' },
      { label: 'Status', href: '/status', icon: 'activity' },
      { label: 'Account Settings', href: '/settings', icon: 'settings' },
    ],
  },
];

// ---------------------------------------------------------------------------
// DeveloperShell
// ---------------------------------------------------------------------------

export function DeveloperShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isAuthenticated, isLoading, actor, logout } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicRoute(pathname)) {
      router.replace('/login');
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  // ── Public mode ──────────────────────────────────────────────────────
  if (isPublicRoute(pathname)) {
    if (pathname === '/login') {
      return <>{children}</>;
    }
    return (
      <>
        <PublicHeader />
        <main id="main-content">{children}</main>
      </>
    );
  }

  // ── Auth loading / redirect guard ────────────────────────────────────
  if (isLoading || !isAuthenticated) {
    return null;
  }

  // ── Authenticated mode ───────────────────────────────────────────────
  function isNavActive(href: string): boolean {
    if (href === '/dashboard') return pathname === '/dashboard';
    return pathname === href || pathname.startsWith(href + '/');
  }

  const initials = actor?.full_name
    ? actor.full_name.split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2)
    : 'D';

  return (
    <div className="flex min-h-screen">
      {/* ── Sidebar ──────────────────────────────────────────────── */}
      <aside className="hidden lg:flex lg:flex-col w-[232px] shrink-0 bg-arc-bg-1 border-r border-arc-border-1 sticky top-0 h-screen overflow-y-auto">
        {/* Branding */}
        <div className="flex items-center gap-2.5 h-14 px-5 border-b border-arc-border-1 shrink-0">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <span className="text-lg font-bold tracking-tight dev-gold-text">ARC</span>
            <span className="inline-flex items-center rounded-full border border-arc-info/30 bg-arc-info-dim px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-arc-info">
              Developer
            </span>
          </Link>
        </div>

        {/* Nav groups */}
        <nav className="flex-1 py-5 space-y-5 px-3" aria-label="Sidebar navigation">
          {SIDEBAR_NAV.map((group) => (
            <div key={group.title}>
              <p className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-arc-text-3">
                {group.title}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = isNavActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={`group flex items-center gap-2.5 px-2.5 py-[7px] text-[13px] font-medium rounded-[var(--arc-radius-button)] transition-all duration-150 ${
                          active
                            ? 'bg-arc-bg-3 text-arc-text-1 shadow-sm'
                            : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-2'
                        }`}
                      >
                        <span className={`transition-colors ${active ? 'text-arc-gold-1' : 'text-arc-text-3 group-hover:text-arc-text-2'}`}>
                          <Icon name={item.icon} />
                        </span>
                        {item.label}
                        {active && (
                          <span className="ml-auto w-1 h-4 rounded-full bg-arc-gold-1" />
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* User footer */}
        <div className="border-t border-arc-border-1 px-4 py-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-arc-gold-dim to-arc-bg-3 border border-arc-border-2 text-xs font-bold text-arc-gold-1">
              {initials}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium text-arc-text-1 truncate">
                {actor?.full_name || 'Developer'}
              </p>
              <p className="text-[11px] text-arc-text-3 truncate">
                {actor?.actor_person_id || ''}
              </p>
            </div>
            <button
              onClick={handleSignOut}
              className="flex items-center gap-1 text-[11px] text-arc-text-3 hover:text-arc-danger transition-colors shrink-0"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOutIcon />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Main content area ────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between h-14 px-6 lg:px-8 border-b border-arc-border-1 bg-arc-bg-1/80 backdrop-blur-xl">
          {/* Mobile branding */}
          <div className="flex items-center gap-3 lg:hidden">
            <Link href="/dashboard" className="flex items-center gap-2">
              <span className="text-lg font-bold tracking-tight dev-gold-text">ARC</span>
              <span className="inline-flex items-center rounded-full border border-arc-info/30 bg-arc-info-dim px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-widest text-arc-info">
                Dev
              </span>
            </Link>
          </div>

          {/* Section breadcrumb */}
          <div className="hidden lg:flex items-center gap-2">
            <p className="text-[13px] font-medium text-arc-text-2">
              {SIDEBAR_NAV.flatMap(g => g.items).find(i => isNavActive(i.href))?.label || 'Developer Portal'}
            </p>
          </div>

          {/* Right side */}
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="text-[12px] text-arc-text-3 hover:text-arc-text-1 transition-colors"
            >
              View Portal
            </Link>
            <span className="h-4 w-px bg-arc-border-1" />
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-arc-gold-dim to-arc-bg-3 border border-arc-border-2 text-[10px] font-bold text-arc-gold-1">
              {initials}
            </span>
            <button
              onClick={handleSignOut}
              className="text-[12px] text-arc-text-3 hover:text-arc-danger transition-colors"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Mobile nav */}
        <div className="lg:hidden border-b border-arc-border-1 bg-arc-bg-1/90">
          <details>
            <summary className="cursor-pointer list-none px-6 py-3 text-[13px] font-medium text-arc-text-2 select-none">
              Navigation
            </summary>
            <div className="border-t border-arc-border-1 max-h-[50vh] overflow-y-auto px-3 py-2">
              {SIDEBAR_NAV.map((group) => (
                <div key={group.title} className="mb-3">
                  <p className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-widest text-arc-text-3">
                    {group.title}
                  </p>
                  {group.items.map((item) => {
                    const active = isNavActive(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex items-center gap-2.5 px-2 py-2 text-[13px] font-medium rounded-[var(--arc-radius-button)] transition-colors ${
                          active
                            ? 'bg-arc-bg-3 text-arc-text-1'
                            : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-2'
                        }`}
                      >
                        <span className={active ? 'text-arc-gold-1' : ''}>
                          <Icon name={item.icon} />
                        </span>
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </div>
          </details>
        </div>

        <main id="main-content" className="flex-1 px-6 lg:px-8 py-6">
          {children}
        </main>
      </div>
    </div>
  );
}

export default DeveloperShell;
