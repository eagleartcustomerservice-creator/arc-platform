'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import type { Chapter } from '../lib/chapters';

const PART_META: Record<string, { color: string; shortLabel: string }> = {
  'part-0-overview':       { color: '#6366f1', shortLabel: 'Overview' },
  'part-1-community':      { color: '#10b981', shortLabel: 'Community' },
  'part-2-production':     { color: '#f59e0b', shortLabel: 'Production' },
  'part-3-creative':       { color: '#ec4899', shortLabel: 'Creative' },
  'part-4-governance':     { color: '#8b5cf6', shortLabel: 'Governance' },
  'part-5-cortex':         { color: '#00d4ff', shortLabel: 'Cortex' },
  'part-6-administration': { color: '#f97316', shortLabel: 'Administration' },
  'part-7-developer':      { color: '#94a3b8', shortLabel: 'Developer' },
};

interface Props {
  chapters: Chapter[];
}

export default function SidebarNav({ chapters }: Props) {
  const pathname = usePathname();

  const activePart = chapters.find(ch => pathname === `/manual/${ch.slug}`)?.part;

  // Active part open, others closed when reading a chapter; all open on landing
  const [openParts, setOpenParts] = useState<Record<string, boolean>>(() => {
    const partKeys = [...new Set(chapters.map(ch => ch.part))];
    return Object.fromEntries(partKeys.map(p => [p, !activePart || p === activePart]));
  });

  const togglePart = (part: string) =>
    setOpenParts(prev => ({ ...prev, [part]: !prev[part] }));

  const parts: Record<string, Chapter[]> = {};
  for (const ch of chapters) {
    if (!parts[ch.part]) parts[ch.part] = [];
    parts[ch.part].push(ch);
  }

  return (
    <nav className="sidebar">
      <div className="sidebar-logo">
        <Link href="/manual" style={{ textDecoration: 'none' }}>
          <div className="sidebar-logo-title">ARC Platform Manual</div>
          <div className="sidebar-logo-sub">Reference · Dictionary · Procedures</div>
        </Link>
      </div>

      {Object.entries(parts).map(([part, chs]) => {
        const meta = PART_META[part] ?? { color: '#94a3b8', shortLabel: part };
        const isOpen = !!openParts[part];

        return (
          <div key={part} className={`part-group${isOpen ? ' open' : ''}`}>
            <div className="part-header" onClick={() => togglePart(part)}>
              <span className="part-dot" style={{ background: meta.color }} />
              <span className="part-label" style={{ color: meta.color }}>{meta.shortLabel}</span>
              <span className="part-arrow">▶</span>
            </div>
            <div className="part-chapters">
              {chs.map(ch => {
                const href = `/manual/${ch.slug}`;
                const isActive = pathname === href;
                return (
                  <Link key={ch.num} href={href} className={`ch-item${isActive ? ' active' : ''}`}>
                    <span className="ch-num">{ch.num}</span>
                    <span className="ch-name">{ch.title}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
