import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Editions',
  description: 'Browse original, limited, open, and digital edition tiers of authenticated artworks.',
  openGraph: {
    title: 'Editions | ARC Marketplace',
    description: 'Browse original, limited, open, and digital edition tiers of authenticated artworks.',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
