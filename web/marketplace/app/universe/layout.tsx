import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'ARC Universe',
  description: 'Explore the ARC Universe — community, governance, and the future of authenticated art.',
  openGraph: {
    title: 'ARC Universe | ARC Marketplace',
    description: 'Explore the ARC Universe — community, governance, and the future of authenticated art.',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
