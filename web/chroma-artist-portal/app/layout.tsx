import '@arc/shared/lib/env';
import type { Metadata } from 'next';
import { Providers } from '@arc/shared/auth/Providers';
import { SkeletonStyles } from '@arc/shared/components/Skeleton';
import { ArtistShell } from '../components/ArtistShell';
import './globals.css';

export const metadata: Metadata = {
  title: 'Chroma Master Artist',
  description: 'Professional creation studio for fine art masterworks',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Inter+Tight:wght@600;700&family=JetBrains+Mono:wght@400;500&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-arc-black text-arc-text-1 antialiased font-sans">
        <SkeletonStyles />
        <Providers>
          <ArtistShell>{children}</ArtistShell>
        </Providers>
      </body>
    </html>
  );
}
