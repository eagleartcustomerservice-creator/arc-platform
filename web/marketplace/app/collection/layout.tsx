import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'My Collection',
  description: 'View your collected authenticated artworks, editions, and on-chain certificates.',
  openGraph: {
    title: 'My Collection | ARC Marketplace',
    description: 'View your collected authenticated artworks, editions, and on-chain certificates.',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
