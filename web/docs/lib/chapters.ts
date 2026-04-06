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
  const content = raw.replace(/^---[\s\S]*?---\n/, '');
  return { content, meta: chapter };
}
