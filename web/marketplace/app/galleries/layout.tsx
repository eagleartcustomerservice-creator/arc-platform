import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Galleries',
  description: 'Explore curated art galleries featuring museum-grade reproductions and limited editions.',
  openGraph: {
    title: 'Galleries | ARC Marketplace',
    description: 'Explore curated art galleries featuring museum-grade reproductions and limited editions.',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
