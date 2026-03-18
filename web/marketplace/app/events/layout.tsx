import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Live Events',
  description: 'Upcoming exhibitions, live drops, and community events in the ARC ecosystem.',
  openGraph: {
    title: 'Live Events | ARC Marketplace',
    description: 'Upcoming exhibitions, live drops, and community events in the ARC ecosystem.',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
