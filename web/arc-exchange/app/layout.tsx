import '@arc/shared/lib/env';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Providers } from '@arc/shared/auth/Providers';
import { SkeletonStyles } from '@arc/shared/components/Skeleton';
import { ExchangeTopNav } from '../components/ExchangeTopNav';
import { MarketTicker } from '../components/MarketTicker';
import './globals.css';

export const metadata: Metadata = {
  title: 'ARC Exchange — Fractional Art Marketplace',
  description: 'Browse, discover, and trade fractional shares in museum-grade fine art',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>

      <body className="bg-arc-black text-arc-text-1 antialiased font-sans">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-[var(--exchange-accent)] focus:text-arc-black focus:rounded-[var(--arc-radius-button)] focus:text-sm focus:font-semibold"
        >
          Skip to content
        </a>
        <SkeletonStyles />
        <Providers>
          <ExchangeTopNav />
          <MarketTicker />
          <main id="main-content" className="min-h-[calc(100vh-var(--arc-topbar-height)-2.5rem)]">
            {children}
          </main>

          {/* ── Site Footer ── */}
          <footer className="border-t border-arc-border-1 mt-8">
            <div className="max-w-[1440px] mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-8">
                {/* Exchange */}
                <div>
                  <h4 className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Exchange</h4>
                  <ul className="space-y-2 text-xs">
                    <li><Link href="/discover" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Discover</Link></li>
                    <li><Link href="/market" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Market</Link></li>
                    <li><Link href="/ipo" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Active IPOs</Link></li>
                    <li><Link href="/analytics" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Analytics</Link></li>
                    <li><Link href="/leaderboard" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Leaderboard</Link></li>
                  </ul>
                </div>

                {/* Account */}
                <div>
                  <h4 className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Account</h4>
                  <ul className="space-y-2 text-xs">
                    <li><Link href="/portfolio" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Portfolio</Link></li>
                    <li><Link href="/orders" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Orders</Link></li>
                    <li><Link href="/watchlist" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Watchlist</Link></li>
                    <li><Link href="/governance" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Governance</Link></li>
                  </ul>
                </div>

                {/* Resources */}
                <div>
                  <h4 className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Resources</h4>
                  <ul className="space-y-2 text-xs">
                    <li><Link href="/about" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">How It Works</Link></li>
                    <li><Link href="/about#faq" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">FAQ</Link></li>
                    <li><Link href="/about#fees" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Fee Structure</Link></li>
                    <li><Link href="/about#security" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Security</Link></li>
                  </ul>
                </div>

                {/* Legal */}
                <div>
                  <h4 className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Legal</h4>
                  <ul className="space-y-2 text-xs">
                    <li><Link href="/about#risks" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Risk Disclosures</Link></li>
                    <li><Link href="/about#governance" className="text-arc-text-2 hover:text-arc-text-1 transition-colors">Governance Model</Link></li>
                  </ul>
                </div>
              </div>

              {/* Copyright + disclaimer */}
              <div className="border-t border-arc-border-1 pt-6 space-y-2">
                <p className="text-[10px] text-arc-text-3">
                  ARC Exchange. All rights reserved. Fractional art shares are speculative investments.
                </p>
                <p className="text-[10px] text-arc-text-3 leading-relaxed max-w-3xl">
                  Past performance does not guarantee future results. Share prices are determined by market supply and demand.
                  Liquidity is not guaranteed. ARC Exchange does not provide investment, tax, or legal advice.
                </p>
              </div>
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
