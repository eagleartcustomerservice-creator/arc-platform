import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'About ARC',
  description: 'Learn about ARC — the Authenticated Reproduction Certification platform for fine art provenance.',
  openGraph: {
    title: 'About ARC | ARC Marketplace',
    description: 'Learn about ARC — the Authenticated Reproduction Certification platform for fine art provenance.',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
