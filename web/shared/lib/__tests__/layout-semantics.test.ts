import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const LAYOUTS = [
  'admin/app/layout.tsx',
  'artist-portal/app/layout.tsx',
];

const PAGES_REQUIRING_H1: string[] = [];

describe('portal layout semantics', () => {
  for (const relativePath of LAYOUTS) {
    it(`${relativePath} avoids structural h1 headings`, () => {
      const filePath = path.join(process.cwd(), relativePath);
      const source = readFileSync(filePath, 'utf8');

      expect(source).not.toMatch(/<h1\b/i);
    });
  }
});

describe('portal page semantics', () => {
  if (PAGES_REQUIRING_H1.length === 0) {
    it('no pages configured yet', () => {
      expect(true).toBe(true);
    });
  }
  for (const relativePath of PAGES_REQUIRING_H1) {
    it(`${relativePath} includes a primary h1`, () => {
      const filePath = path.join(process.cwd(), relativePath);
      const source = readFileSync(filePath, 'utf8');

      expect(source).toMatch(/<h1\b/i);
    });
  }
});
