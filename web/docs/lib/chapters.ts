import fs from 'fs';
import path from 'path';

const MANUAL_DIR = process.env.DOCS_MANUAL_DIR ?? path.join(process.cwd(), '../../docs/manual');

export interface Chapter {
  num: string;
  title: string;
  file: string;
  status: 'complete' | 'in-progress' | 'not-started';
  part: string;
  slug: string;
  lastUpdated?: string;
  cluster?: string;
}

function parseFrontmatter(raw: string): Record<string, string> {
  const m = raw.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
  const result: Record<string, string> = {};
  for (const line of m[1].split('\n')) {
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const k = line.slice(0, colon).trim();
    const v = line.slice(colon + 1).trim().replace(/^"|"$/g, '');
    if (k) result[k] = v;
  }
  return result;
}

export function getAllChapters(): Chapter[] {
  const indexPath = path.join(MANUAL_DIR, 'index.md');
  const content = fs.readFileSync(indexPath, 'utf8');
  const chapters: Chapter[] = [];

  const rowRegex = /^\|\s*`\[([x~\s])\]`\s*\|\s*(\d+)\s*\|\s*([^|]+)\s*\|\s*`([^`]+)`\s*\|/gm;
  let match;
  while ((match = rowRegex.exec(content)) !== null) {
    const [, statusChar, num, title, file] = match;
    const paddedNum = num.trim().padStart(2, '0');
    chapters.push({
      num: paddedNum,
      title: title.trim(),
      file: file.trim(),
      status: statusChar === 'x' ? 'complete' : statusChar === '~' ? 'in-progress' : 'not-started',
      part: file.trim().split('/')[0],
      slug: file.trim().replaceAll('/', '-').replace('.md', ''),
    });
  }

  return chapters;
}

export function getChapterContent(slug: string): { content: string; meta: Chapter } | null {
  const chapters = getAllChapters();
  const chapter = chapters.find(c => c.slug === slug);
  if (!chapter) return null;

  const filePath = path.join(MANUAL_DIR, chapter.file);
  if (!fs.existsSync(filePath)) return null;

  const raw = fs.readFileSync(filePath, 'utf8');
  const fm = parseFrontmatter(raw);
  chapter.lastUpdated = fm.last_updated;
  chapter.cluster = fm.cluster;

  // Strip frontmatter, then the redundant H1 title and metadata line
  // (the chapter header in the page renders these already)
  const content = raw
    .replace(/^---[\s\S]*?---\n+/, '')          // strip YAML frontmatter
    .replace(/^#[^\n]+\n+/, '')                 // strip H1 (shown in page header)
    .replace(/^\*\*Part:?\*\*[^\n]+\n+/, '')    // strip **Part:** metadata line
    .replace(/^---+\n+/, '');                   // strip first <hr> after metadata
  return { content, meta: chapter };
}
