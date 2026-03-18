import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Shop',
  description: 'Shop authenticated fine art prints and digital editions with on-chain certificates of authenticity.',
  openGraph: {
    title: 'Shop | ARC Marketplace',
    description: 'Shop authenticated fine art prints and digital editions with on-chain certificates of authenticity.',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
