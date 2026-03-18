import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Discover',
  description: 'Browse the latest authenticated artworks, curated galleries, and featured artists on ARC.',
  openGraph: {
    title: 'Discover | ARC Marketplace',
    description: 'Browse the latest authenticated artworks, curated galleries, and featured artists on ARC.',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
