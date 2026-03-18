import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Verify Certificate',
  description: 'Verify the authenticity of any ARC certificate of authenticity by entering its number.',
  openGraph: {
    title: 'Verify Certificate | ARC Marketplace',
    description: 'Verify the authenticity of any ARC certificate of authenticity by entering its number.',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
