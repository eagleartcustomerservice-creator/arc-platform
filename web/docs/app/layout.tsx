import type { Metadata } from 'next';
import { getAllChapters } from '../lib/chapters';
import SidebarNav from '../components/SidebarNav';
import './globals.css';

export const metadata: Metadata = {
  title: 'ARC Platform Manual',
  description: 'Operator, administrator, and developer reference manual for the ARC platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const chapters = getAllChapters();

  return (
    <html lang="en">
      <body>
        <div className="shell">
          <SidebarNav chapters={chapters} />
          <main className="main">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
