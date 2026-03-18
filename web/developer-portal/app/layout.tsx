import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';

export const metadata: Metadata = {
  title: 'ARC Developer Portal',
  description: 'API docs, SDK integration guides, webhook operations, and platform status',
};

const NAV = [
  { href: '/', label: 'Overview' },
  { href: '/docs', label: 'Docs' },
  { href: '/api-reference', label: 'API Reference' },
  { href: '/sdks', label: 'SDKs' },
  { href: '/webhooks', label: 'Webhooks' },
  { href: '/status', label: 'Status' },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-arc-black text-arc-text-1 antialiased font-sans">
        <header className="sticky top-0 z-50 border-b border-arc-border-1 bg-arc-bg-1/90 backdrop-blur-xl">
          <div className="mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-6 lg:px-8">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="text-lg font-bold tracking-tight text-arc-gold-1">ARC</span>
              <span className="inline-flex items-center rounded-full border border-arc-info bg-arc-info-dim px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-arc-info">
                Developer
              </span>
            </Link>
            <nav className="flex items-center justify-center gap-1" aria-label="Developer portal navigation">
              {NAV.map(({ href, label }) => (
                <Link
                  key={href}
                  href={href}
                  className="px-3 py-2 text-sm font-medium text-arc-text-2 rounded-[var(--arc-radius-button)] transition-colors hover:bg-arc-bg-3 hover:text-arc-text-1"
                >
                  {label}
                </Link>
              ))}
            </nav>
            <div className="flex items-center justify-end">
              <Link
                href="/login"
                className="rounded-[var(--arc-radius-button)] border border-arc-gold-1/40 bg-arc-gold-dim px-4 py-1.5 text-sm font-semibold text-arc-gold-1 transition-colors hover:bg-arc-gold-1/20"
              >
                Log in
              </Link>
            </div>
          </div>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
