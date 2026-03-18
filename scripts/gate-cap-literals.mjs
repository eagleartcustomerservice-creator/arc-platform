import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { CAPABILITIES } from '../dist-app/auth/capabilities.js';

const SRC_DIR = path.join(process.cwd(), 'src');
const DOCS_FILE = path.join(process.cwd(), 'docs', 'CAPS.md');

const allowed = new Set(Object.values(CAPABILITIES));

const capRegex = /cap:[a-z0-9_]+(?:\.[a-z0-9_]+)*/g;

function walk(dir, out) {
  for (const entry of readdirSync(dir)) {
    const fullPath = path.join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      walk(fullPath, out);
    } else if (stats.isFile() && fullPath.endsWith('.ts')) {
      out.push(fullPath);
    }
  }
}

const files = [];
walk(SRC_DIR, files);
if (statSync(DOCS_FILE).isFile()) {
  files.push(DOCS_FILE);
}

const violations = [];
for (const filePath of files) {
  const content = readFileSync(filePath, 'utf8');
  const matches = content.match(capRegex) ?? [];
  for (const cap of matches) {
    if (!allowed.has(cap)) {
      violations.push({ file: filePath, cap });
    }
  }
}

if (violations.length > 0) {
  console.error('GATE FAIL: unknown cap literal(s) found');
  for (const v of violations) {
    console.error(`${v.file} -> ${v.cap}`);
  }
  process.exit(1);
}

console.log('GATE PASS: cap-literals');
