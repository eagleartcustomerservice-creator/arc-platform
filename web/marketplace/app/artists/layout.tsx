import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Artists',
  description: 'Meet the artists behind ARC-authenticated artworks and explore their collections.',
  openGraph: {
    title: 'Artists | ARC Marketplace',
    description: 'Meet the artists behind ARC-authenticated artworks and explore their collections.',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
