import { getAllChapters, getChapterContent } from '../../../lib/chapters';
import { marked } from 'marked';
import { notFound } from 'next/navigation';

interface Props {
  params: Promise<{ slug: string[] }>;
}

export async function generateStaticParams() {
  const chapters = getAllChapters();
  return chapters.map(ch => ({ slug: [ch.slug] }));
}

export default async function ChapterPage({ params }: Props) {
  const { slug } = await params;
  const slugStr = slug.join('/');
  const result = getChapterContent(slugStr);
  if (!result) notFound();

  const { content, meta } = result;
  const html = marked.parse(content) as string;

  return (
    <div>
      <div style={{
        fontSize: 11, color: '#888', marginBottom: 8,
        fontFamily: 'monospace', background: '#f4f4f4',
        padding: '4px 10px', borderLeft: '3px solid #ccc',
      }}>
        {meta.part.replace('part-', 'Part ').replace('-', ' — ').replace(/\b\w/g, l => l.toUpperCase())}
        {' · '}
        Status: {meta.status === 'complete' ? '✓ Complete' : meta.status === 'in-progress' ? '~ In Progress' : '○ Not Started'}
      </div>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
