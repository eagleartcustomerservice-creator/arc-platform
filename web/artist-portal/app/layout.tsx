import '@arc/shared/lib/env';
import type { Metadata } from 'next';
import { SessionProviders } from '@arc/shared/auth';
import { SkeletonStyles } from '@arc/shared/components/Skeleton';
import AuthenticatedShell from '../components/AuthenticatedShell';
import './globals.css';

export const metadata: Metadata = {
  title: 'ARC Creator',
  description:
    'Manage your authenticated art editions, earnings, and provenance',
};

/* ------------------------------------------------------------------ */
/*  Root Layout                                                        */
/* ------------------------------------------------------------------ */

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
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@500;600;700&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>

      <body className="bg-arc-black text-arc-text-1 antialiased font-sans">
       <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-arc-gold-1 focus:text-arc-black focus:rounded-[var(--arc-radius-button)] focus:text-sm focus:font-semibold">Skip to content</a>
       <SkeletonStyles />
       <SessionProviders>
        <AuthenticatedShell>
          {children}
        </AuthenticatedShell>
       </SessionProviders>
      </body>
    </html>
  );
}
