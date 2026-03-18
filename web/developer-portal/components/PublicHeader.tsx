'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV_LINKS = [
  { href: '/', label: 'Overview' },
  { href: '/docs', label: 'Docs' },
  { href: '/api-reference', label: 'API Reference' },
  { href: '/sdks', label: 'SDKs' },
  { href: '/webhooks', label: 'Webhooks' },
  { href: '/status', label: 'Status' },
  { href: '/pricing', label: 'Pricing' },
];

export function PublicHeader() {
  const pathname = usePathname();

  function isActive(href: string): boolean {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(href + '/');
  }

  return (
    <header className="sticky top-0 z-50 border-b border-arc-border-1 bg-arc-black/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6 lg:px-8">
        {/* Left -- branding */}
        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <span className="text-lg font-bold tracking-tight text-arc-gold-1">ARC</span>
          <span className="hidden sm:inline-flex items-center rounded-full border border-arc-info/30 bg-arc-info-dim px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-arc-info">
            Developer
          </span>
        </Link>

        {/* Center -- navigation */}
        <nav className="hidden md:flex items-center gap-0.5" aria-label="Developer portal navigation">
          {NAV_LINKS.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={`relative px-3 py-1.5 text-[13px] font-medium transition-colors ${
                isActive(href)
                  ? 'text-arc-text-1'
                  : 'text-arc-text-3 hover:text-arc-text-1'
              }`}
            >
              {label}
              {isActive(href) && (
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 h-[2px] w-4 rounded-full bg-arc-gold-1" />
              )}
            </Link>
          ))}
        </nav>

        {/* Right -- sign-in CTA */}
        <div className="flex items-center shrink-0">
          <Link
            href="/login"
            className="arc-glint inline-flex items-center gap-1.5 px-4 py-1.5 text-[13px] font-semibold rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-black hover:bg-arc-gold-2 transition-colors"
          >
            Sign In
          </Link>
        </div>
      </div>
    </header>
  );
}

export default PublicHeader;
