import '@arc/shared/lib/env';
import type { Metadata } from 'next';
import { NavBar } from '../components/NavBar';
import { Footer } from '../components/Footer';
import './globals.css';

export const metadata: Metadata = {
  title: 'EAGLE Print Studio — Fine Art & Commercial Print Fulfillment',
  description:
    'Museum-grade fine art giclée, canvas, metal, and large-format printing. Print on demand and commercial fulfillment at any scale.',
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
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-[#f77f00] focus:text-white focus:rounded-[var(--arc-radius-button)] focus:text-sm focus:font-semibold"
        >
          Skip to content
        </a>

        <div className="flex min-h-screen flex-col">
          <NavBar />
          <main id="main-content" className="flex-1">
            {children}
          </main>
          <Footer />
        </div>
      </body>
    </html>
  );
}
