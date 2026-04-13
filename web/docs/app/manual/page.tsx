import { getAllChapters } from '../../lib/chapters';
import Link from 'next/link';

const PART_META: Record<string, { label: string; color: string; desc: string }> = {
  'part-0-overview':       { label: 'Part 0 — Overview',       color: '#6366f1', desc: 'Platform architecture, authentication model, and CBAC access control' },
  'part-1-community':      { label: 'Part 1 — Community',      color: '#10b981', desc: 'Marketplace, creator portal, community features, and public portal' },
  'part-2-production':     { label: 'Part 2 — Production',     color: '#f59e0b', desc: 'Eagle print pipeline, EFOS RIP, sublimation, and fulfillment operations' },
  'part-3-creative':       { label: 'Part 3 — Creative',       color: '#ec4899', desc: 'Chroma studio, CMS, CMA artist tools, and color engine' },
  'part-4-governance':     { label: 'Part 4 — Governance',     color: '#8b5cf6', desc: 'Trust center, licensing portal, developer API, and exchange portals' },
  'part-5-cortex':         { label: 'Part 5 — Cortex',         color: '#00d4ff', desc: 'AI orchestration shell, Constellation UI, and PTT command system' },
  'part-6-administration': { label: 'Part 6 — Administration', color: '#f97316', desc: 'Infrastructure, database operations, monitoring, security, and backup' },
  'part-7-developer':      { label: 'Part 7 — Developer',      color: '#94a3b8', desc: 'REST API reference, webhooks, capability tables, and rate limits' },
};

export default function ManualIndex() {
  const chapters = getAllChapters();
  const complete = chapters.filter(c => c.status === 'complete').length;

  const parts: Record<string, typeof chapters> = {};
  for (const ch of chapters) {
    if (!parts[ch.part]) parts[ch.part] = [];
    parts[ch.part].push(ch);
  }

  return (
    <div className="manual-landing">
      <h1 className="manual-landing-h1">ARC Platform <em>Manual</em></h1>
      <p className="manual-landing-sub">
        The authoritative operator, administrator, and developer reference.
        Exact definitions, step-by-step procedures, complete API endpoints, error codes,
        capability tables, and keyboard shortcuts. {complete} of {chapters.length} chapters complete.
      </p>

      <div className="manual-stats">
        <div className="manual-stat">
          <div className="manual-stat-num">{chapters.length}</div>
          <div className="manual-stat-lbl">Chapters</div>
        </div>
        <div className="manual-stat">
          <div className="manual-stat-num">8</div>
          <div className="manual-stat-lbl">Parts</div>
        </div>
        <div className="manual-stat">
          <div className="manual-stat-num">22</div>
          <div className="manual-stat-lbl">Portals</div>
        </div>
        <div className="manual-stat">
          <div className="manual-stat-num">160+</div>
          <div className="manual-stat-lbl">Capabilities</div>
        </div>
      </div>

      <div className="section-lbl">Contents</div>
      <div className="part-cards">
        {Object.entries(parts).map(([part, chs]) => {
          const meta = PART_META[part] ?? { label: part, color: '#94a3b8', desc: '' };
          const first = chs[0];
          return (
            <Link
              key={part}
              href={`/manual/${first.slug}`}
              className="part-card"
              style={{ borderTopColor: meta.color }}
            >
              <div className="part-card-num" style={{ color: meta.color }}>{meta.label}</div>
              <div className="part-card-desc">{meta.desc}</div>
              <div className="part-card-count">{chs.length} chapters</div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
