import '@arc/shared/lib/env';
import type { Metadata } from 'next';
import Link from 'next/link';
import { SkeletonStyles } from '@arc/shared/components/Skeleton';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://marketplace.arc.art'),
  title: {
    default: 'ARC Marketplace',
    template: '%s | ARC Marketplace',
  },
  description: 'Discover and collect authenticated, tokenized fine art editions backed by on-chain certificates of authenticity.',
  openGraph: {
    type: 'website',
    siteName: 'ARC Marketplace',
    title: 'ARC Marketplace — Authenticated Art, Tokenized Editions',
    description: 'Discover and collect authenticated, tokenized fine art editions backed by on-chain certificates of authenticity.',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ARC Marketplace',
    description: 'Discover and collect authenticated, tokenized fine art editions.',
  },
  robots: {
    index: true,
    follow: true,
  },
};

/* ── Sidebar nav items with inline Heroicon outline paths ── */
const navItems = [
  {
    label: 'Home',
    href: '/',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 12l8.954-8.955a1.126 1.126 0 011.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" />
      </svg>
    ),
  },
  {
    label: 'Galleries',
    href: '/galleries',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
      </svg>
    ),
  },
  {
    label: 'Artists',
    href: '/artists',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z" />
      </svg>
    ),
  },
  {
    label: 'Shop',
    href: '/shop',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007zM8.625 10.5a.375.375 0 11-.75 0 .375.375 0 01.75 0zm7.5 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
      </svg>
    ),
  },
  {
    label: 'Dashboard',
    href: '/dashboard',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
      </svg>
    ),
  },
  {
    label: 'My Collection',
    href: '/collection',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.182 15.182a4.5 4.5 0 01-6.364 0M21 12a9 9 0 11-18 0 9 9 0 0118 0zM9.75 9.75c0 .414-.168.75-.375.75S9 10.164 9 9.75 9.168 9 9.375 9s.375.336.375.75zm-.375 0h.008v.015h-.008V9.75zm5.625 0c0 .414-.168.75-.375.75s-.375-.336-.375-.75.168-.75.375-.75.375.336.375.75zm-.375 0h.008v.015h-.008V9.75z" />
      </svg>
    ),
  },
  {
    label: 'Asset Passport',
    href: '/passport',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
      </svg>
    ),
  },
  {
    label: 'Live Events',
    href: '/events',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.348 14.652a3.75 3.75 0 010-5.304m5.304 0a3.75 3.75 0 010 5.304m-7.425 2.121a6.75 6.75 0 010-9.546m9.546 0a6.75 6.75 0 010 9.546M5.106 18.894c-3.808-3.807-3.808-9.98 0-13.788m13.788 0c3.808 3.807 3.808 9.98 0 13.788M12 12h.008v.008H12V12zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
      </svg>
    ),
  },
  {
    label: 'ARC Universe',
    href: '/universe',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456z" />
      </svg>
    ),
  },
  {
    label: 'Earn ARCCoin',
    href: '/earn',
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
      </svg>
    ),
  },
];

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
      </head>
      <body className="bg-arc-black text-arc-text-1 antialiased">
        <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-arc-gold-1 focus:text-arc-black focus:rounded-[var(--arc-radius-button)] focus:text-sm focus:font-semibold">Skip to content</a>
        <SkeletonStyles />
        <div className="flex min-h-screen">
            {/* ── Left Sidebar ── */}
            <aside className="hidden lg:flex flex-col fixed top-0 left-0 bottom-0 w-[var(--arc-nav-width)] bg-arc-bg-1 border-r border-arc-border-1 z-40">
              {/* Logo */}
              <div className="h-[var(--arc-topbar-height)] flex items-center px-5 border-b border-arc-border-1">
                <Link href="/" className="flex items-center gap-2.5">
                  <span className="text-xl font-bold text-arc-text-1 tracking-tight">ARC</span>
                  <span className="text-[0.55rem] font-semibold text-arc-gold-1 uppercase tracking-[0.18em]">Marketplace</span>
                </Link>
              </div>

              {/* Nav items */}
              <nav className="flex-1 overflow-y-auto py-4 px-3">
                <ul className="space-y-0.5">
                  {navItems.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className="group flex items-center gap-3 px-3 py-2.5 rounded-[var(--arc-radius-small)] text-sm font-medium text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-2 transition-all duration-[var(--arc-transition-fast)] [&.active]:text-arc-gold-1 [&.active]:bg-arc-gold-dim"
                      >
                        <span className="text-arc-text-3 group-hover:text-arc-text-1 transition-colors duration-[var(--arc-transition-fast)]">
                          {item.icon}
                        </span>
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>

              {/* Sidebar footer */}
              <div className="px-5 py-4 border-t border-arc-border-1">
                <p className="text-[0.625rem] text-arc-text-3 leading-relaxed">
                  ARC &mdash; Authenticated<br />Reproduction Certification
                </p>
              </div>
            </aside>

            {/* ── Main column (pushed right on lg+) ── */}
            <div className="flex flex-col flex-1 lg:pl-[var(--arc-nav-width)]">
              {/* Topbar */}
              <header className="sticky top-0 z-50 bg-arc-black/80 backdrop-blur-xl border-b border-arc-border-1">
                <div className="flex items-center justify-between h-[var(--arc-topbar-height)] px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)]">
                  {/* Mobile logo (hidden on lg+) */}
                  <div className="flex items-center gap-3 lg:hidden">
                    <Link href="/" className="flex items-center gap-2">
                      <span className="text-xl font-bold text-arc-text-1 tracking-tight">ARC</span>
                      <span className="text-[0.55rem] font-semibold text-arc-gold-1 uppercase tracking-[0.18em]">Marketplace</span>
                    </Link>
                  </div>

                  {/* Search */}
                  <div className="hidden lg:flex items-center flex-1">
                    <div className="relative w-full max-w-md">
                      <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-arc-text-3" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                      <input
                        type="text"
                        placeholder="Search artworks, artists, galleries..."
                        className="w-full bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] pl-9 pr-4 py-2 text-[0.8125rem] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none transition-colors duration-[var(--arc-transition-fast)]"
                      />
                    </div>
                  </div>

                  {/* Right actions */}
                  <div className="flex items-center gap-4">
                    <Link
                      href="/discover"
                      aria-label="Discover"
                      className="lg:hidden text-arc-text-3 hover:text-arc-text-1 transition-colors"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                    </Link>
                    <Link
                      href="/login"
                      className="text-[0.8125rem] font-medium text-arc-text-2 hover:text-arc-gold-1 transition-colors duration-[var(--arc-transition-fast)]"
                    >
                      Sign In
                    </Link>
                  </div>
                </div>

                {/* Mobile nav (horizontal scroll) */}
                <nav className="lg:hidden flex items-center gap-1 px-[var(--arc-page-x)] pb-2 overflow-x-auto scrollbar-none">
                  {navItems.slice(0, 6).map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 rounded-[var(--arc-radius-pill)] text-[0.75rem] font-medium text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-2 transition-all duration-[var(--arc-transition-fast)]"
                    >
                      <span className="w-4 h-4 [&>svg]:w-4 [&>svg]:h-4">{item.icon}</span>
                      {item.label}
                    </Link>
                  ))}
                </nav>
              </header>

              {/* Page content */}
              <main id="main-content" className="flex-1 min-h-[calc(100vh-var(--arc-topbar-height))]">{children}</main>

              {/* Footer */}
              <footer className="border-t border-arc-border-1 mt-24 bg-arc-bg-1">
                <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-12">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
                    <div>
                      <h3 className="text-[0.75rem] font-semibold text-arc-text-1 uppercase tracking-wider mb-3">Marketplace</h3>
                      <ul className="space-y-2 text-[0.8125rem] text-arc-text-2">
                        <li><Link href="/discover" className="hover:text-arc-text-1 transition-colors">Discover</Link></li>
                        <li><Link href="/galleries" className="hover:text-arc-text-1 transition-colors">Galleries</Link></li>
                        <li><Link href="/artists" className="hover:text-arc-text-1 transition-colors">Artists</Link></li>
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-[0.75rem] font-semibold text-arc-text-1 uppercase tracking-wider mb-3">Collect</h3>
                      <ul className="space-y-2 text-[0.8125rem] text-arc-text-2">
                        <li><Link href="/editions" className="hover:text-arc-text-1 transition-colors">Editions</Link></li>
                        <li><Link href="/shop" className="hover:text-arc-text-1 transition-colors">Shop</Link></li>
                        <li><Link href="/earn" className="hover:text-arc-text-1 transition-colors">Earn ARCCoin</Link></li>
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-[0.75rem] font-semibold text-arc-text-1 uppercase tracking-wider mb-3">Trust</h3>
                      <ul className="space-y-2 text-[0.8125rem] text-arc-text-2">
                        <li><Link href="/verify" className="hover:text-arc-text-1 transition-colors">Verify Certificate</Link></li>
                        <li><Link href="/about" className="hover:text-arc-text-1 transition-colors">About ARC</Link></li>
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-[0.75rem] font-semibold text-arc-text-1 uppercase tracking-wider mb-3">Community</h3>
                      <ul className="space-y-2 text-[0.8125rem] text-arc-text-2">
                        <li><Link href="/universe" className="hover:text-arc-text-1 transition-colors">ARC Universe</Link></li>
                        <li><Link href="/events" className="hover:text-arc-text-1 transition-colors">Live Events</Link></li>
                      </ul>
                    </div>
                  </div>
                  <div className="mt-8 pt-8 border-t border-arc-border-1 text-[0.6875rem] text-arc-text-3">
                    ARC &mdash; Authenticated Reproduction Certification
                  </div>
                </div>
              </footer>
            </div>
          </div>
      </body>
    </html>
  );
}
