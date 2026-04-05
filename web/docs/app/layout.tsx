import type { Metadata } from 'next';
import { getAllChapters } from '../lib/chapters';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'ARC Platform Manual',
  description: 'Operator, administrator, and developer manual for the ARC platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const chapters = getAllChapters();

  const parts: Record<string, typeof chapters> = {};
  for (const ch of chapters) {
    if (!parts[ch.part]) parts[ch.part] = [];
    parts[ch.part].push(ch);
  }

  const partLabels: Record<string, string> = {
    'part-0-overview': 'Part 0 — Overview',
    'part-1-community': 'Part 1 — Community',
    'part-2-production': 'Part 2 — Production',
    'part-3-creative': 'Part 3 — Creative',
    'part-4-governance': 'Part 4 — Governance',
    'part-5-cortex': 'Part 5 — Cortex',
    'part-6-administration': 'Part 6 — Administration',
    'part-7-developer': 'Part 7 — Developer',
  };

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: 'Georgia, serif', display: 'flex', minHeight: '100vh' }}>
        <nav style={{
          width: 260, flexShrink: 0, background: '#0e0f14', color: '#e2e8f0',
          padding: '1.5rem 1rem', overflowY: 'auto', position: 'sticky',
          top: 0, height: '100vh',
        }}>
          <div style={{ fontWeight: 'bold', fontSize: 13, color: '#fbbf24', letterSpacing: '0.08em', marginBottom: '1.5rem' }}>
            ARC PLATFORM MANUAL
          </div>
          {Object.entries(parts).map(([part, chs]) => (
            <div key={part} style={{ marginBottom: '1rem' }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '0.4rem' }}>
                {partLabels[part] ?? part}
              </div>
              {chs.map(ch => (
                <Link
                  key={ch.num}
                  href={`/manual/${ch.slug}`}
                  style={{
                    display: 'block', padding: '3px 8px', fontSize: 12,
                    color: ch.status === 'complete' ? '#e2e8f0' : '#475569',
                    textDecoration: 'none', borderRadius: 3,
                  }}
                >
                  {ch.status === 'complete' ? '✓' : ch.status === 'in-progress' ? '~' : '○'} {ch.num}. {ch.title}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <main style={{ flex: 1, padding: '2rem 3rem', maxWidth: 820, lineHeight: 1.7 }}>
          {children}
        </main>
      </body>
    </html>
  );
}
