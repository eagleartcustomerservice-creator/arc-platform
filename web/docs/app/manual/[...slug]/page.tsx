import { getAllChapters, getChapterContent } from '../../../lib/chapters';
import { marked } from 'marked';
import { notFound } from 'next/navigation';
import Link from 'next/link';

interface Props {
  params: Promise<{ slug: string[] }>;
}

export async function generateStaticParams() {
  const chapters = getAllChapters();
  return chapters.map(ch => ({ slug: [ch.slug] }));
}

const PART_LABELS: Record<string, string> = {
  'part-0-overview':       'Part 0 — Overview',
  'part-1-community':      'Part 1 — Community',
  'part-2-production':     'Part 2 — Production',
  'part-3-creative':       'Part 3 — Creative',
  'part-4-governance':     'Part 4 — Governance',
  'part-5-cortex':         'Part 5 — Cortex',
  'part-6-administration': 'Part 6 — Administration',
  'part-7-developer':      'Part 7 — Developer',
};

const PART_COLORS: Record<string, string> = {
  'part-0-overview':       '#6366f1',
  'part-1-community':      '#10b981',
  'part-2-production':     '#f59e0b',
  'part-3-creative':       '#ec4899',
  'part-4-governance':     '#8b5cf6',
  'part-5-cortex':         '#00d4ff',
  'part-6-administration': '#f97316',
  'part-7-developer':      '#94a3b8',
};

export default async function ChapterPage({ params }: Props) {
  const { slug } = await params;
  const slugStr = slug.join('/');
  const result = getChapterContent(slugStr);
  if (!result) notFound();

  const { content, meta } = result;
  const html = marked.parse(content) as string;

  const chapters = getAllChapters();
  const idx = chapters.findIndex(c => c.slug === slugStr);
  const prev = idx > 0 ? chapters[idx - 1] : null;
  const next = idx < chapters.length - 1 ? chapters[idx + 1] : null;

  const partLabel = PART_LABELS[meta.part] ?? meta.part;
  const partColor = PART_COLORS[meta.part] ?? '#94a3b8';

  return (
    <div className="chapter-wrap">
      <div className="ch-breadcrumb">
        <Link href="/manual">Manual</Link>
        <span className="ch-breadcrumb-sep">›</span>
        <span style={{ color: partColor }}>{partLabel}</span>
        <span className="ch-breadcrumb-sep">›</span>
        <span style={{ color: 'var(--text)' }}>Ch {meta.num}</span>
      </div>

      <div className="ch-header">
        <div className="ch-header-eyebrow" style={{ color: partColor }}>
          Chapter {meta.num}
          {meta.cluster ? ` · ${meta.cluster}` : ''}
        </div>
        <div className="ch-header-title">{meta.title}</div>
        <div className="ch-header-meta">
          <span style={{ color: partColor }}>{partLabel}</span>
          {meta.lastUpdated && (
            <span>Updated {meta.lastUpdated}</span>
          )}
          <span className="ch-status-badge">
            {meta.status === 'complete'
              ? '✓ Complete'
              : meta.status === 'in-progress'
              ? '~ In Progress'
              : '○ Pending'}
          </span>
        </div>
      </div>

      <div className="ch-content" dangerouslySetInnerHTML={{ __html: html }} />

      <div className="ch-nav">
        {prev ? (
          <Link href={`/manual/${prev.slug}`} className="ch-nav-link">
            <span className="ch-nav-dir">← Previous Chapter</span>
            <span className="ch-nav-title">Ch {prev.num} — {prev.title}</span>
          </Link>
        ) : <span />}
        {next ? (
          <Link href={`/manual/${next.slug}`} className="ch-nav-link right">
            <span className="ch-nav-dir">Next Chapter →</span>
            <span className="ch-nav-title">Ch {next.num} — {next.title}</span>
          </Link>
        ) : <span />}
      </div>
    </div>
  );
}
