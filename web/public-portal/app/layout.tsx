import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'ARC — Authenticated Reproduction Certification',
  description:
    'Museum-grade verification, provenance, and licensing for fine art and cultural assets. Verify authenticity, control rights, and license at scale.',
};

/* ── Public nav structure ──────────────────────────────────── */

const PUBLIC_NAV = [
  { href: '/', label: 'Home' },
  { href: '/for-collectors', label: 'Collectors' },
  { href: '/for-creators', label: 'Creators' },
  { href: '/for-institutions', label: 'Institutions' },
  { href: '/how-it-works', label: 'How It Works' },
  { href: '/verify', label: 'Verify' },
  { href: '/licensing', label: 'Licensing' },
];

/* ── Layout ────────────────────────────────────────────────── */

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700;800&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>

      <body className="bg-arc-black text-arc-text-1 antialiased font-sans">
        {/* ── Top Navigation ──────────────────────────── */}
        <header className="sticky top-0 z-50 border-b border-arc-border-1 bg-arc-bg-1/80 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6 lg:px-8">
            {/* Brand */}
            <Link href="/" className="flex items-center gap-2.5 group">
              <span className="text-lg font-bold tracking-tight text-arc-gold-1 font-display transition-colors group-hover:text-arc-gold-2">
                ARC
              </span>
              <span className="inline-flex items-center px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-arc-gold-1 bg-arc-gold-dim rounded-full border border-arc-gold-border">
                Trust
              </span>
            </Link>

            {/* Nav links */}
            <nav className="hidden md:flex items-center gap-1" aria-label="Main navigation">
              {PUBLIC_NAV.map(({ href, label }) => (
                <Link
                  key={href}
                  href={href}
                  className="px-3 py-2 text-sm font-medium text-arc-text-2 rounded-[var(--arc-radius-button)] transition-all duration-[var(--arc-transition-fast)] hover:bg-arc-bg-3 hover:text-arc-text-1"
                >
                  {label}
                </Link>
              ))}
            </nav>

            {/* CTA */}
            <div className="flex items-center gap-3">
              <Link
                href="/verify"
                className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-arc-text-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border hover:text-arc-gold-1 transition-all duration-[var(--arc-transition-fast)]"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
                Verify
              </Link>
              <a
                href={process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3300'}
                className="inline-flex items-center px-4 py-2 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-all duration-[var(--arc-transition-fast)] shadow-[var(--arc-shadow-gold-glow)]"
              >
                Sign In
              </a>
            </div>
          </div>
        </header>

        {/* ── Main Content ────────────────────────────── */}
        <main className="min-h-screen">
          {children}
        </main>

        {/* ── Footer ──────────────────────────────────── */}
        <footer className="border-t border-arc-border-1 bg-arc-bg-1">
          <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8">
            <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
              {/* Product */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Product</h3>
                <ul className="space-y-3">
                  <li><Link href="/for-collectors" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">For Collectors</Link></li>
                  <li><Link href="/for-creators" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">For Creators</Link></li>
                  <li><Link href="/for-institutions" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">For Institutions</Link></li>
                  <li><Link href="/verify" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Verify</Link></li>
                </ul>
              </div>
              {/* Licensing */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Licensing</h3>
                <ul className="space-y-3">
                  <li><Link href="/licensing" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Overview</Link></li>
                  <li><Link href="/licensing/request" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Request Access</Link></li>
                  <li><Link href="/licensing/catalog" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Catalog</Link></li>
                </ul>
              </div>
              {/* Company */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Company</h3>
                <ul className="space-y-3">
                  <li><Link href="/about" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">About ARC</Link></li>
                  <li><Link href="/how-it-works" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">How It Works</Link></li>
                </ul>
              </div>
              {/* Trust */}
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Trust</h3>
                <ul className="space-y-3">
                  <li><Link href="/verify" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">Verification</Link></li>
                  <li><span className="text-sm text-arc-text-3">Provenance Chain</span></li>
                  <li><span className="text-sm text-arc-text-3">Attestation Layer</span></li>
                </ul>
              </div>
            </div>

            <div className="mt-12 flex items-center justify-between border-t border-arc-border-1 pt-8">
              <div className="flex items-center gap-3">
                <span className="text-lg font-bold text-arc-gold-1 font-display">ARC</span>
                <span className="text-xs text-arc-text-3">Authenticated Reproduction Certification</span>
              </div>
              <p className="text-xs text-arc-text-3">© {new Date().getFullYear()} ARC Trust System. All rights reserved.</p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
