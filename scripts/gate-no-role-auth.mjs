import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC_DIR = path.join(process.cwd(), 'src');
const ALLOWLIST = new Set([
  path.join(SRC_DIR, 'auth', 'caps.ts'),
  path.join(SRC_DIR, 'auth', 'roleMap.ts'),
  path.join(SRC_DIR, 'auth', 'token.ts'),
  path.join(SRC_DIR, 'routes', 'auth.ts'),
  path.join(SRC_DIR, 'services', 'mutationGate.ts')
]);

const patterns = [
  /actor\.roles\b/,
  /roles\s*\.includes\s*\(/,
  /roles\s*\?\.includes\s*\(/,
  /roles\s*\.some\s*\(/,
  /roles\s*\.every\s*\(/,
  /roles\s*\.filter\s*\(/,
  /roles\s*\.map\s*\(/
];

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

const violations = [];
for (const filePath of files) {
  if (ALLOWLIST.has(filePath)) continue;
  const content = readFileSync(filePath, 'utf8');
  const lines = content.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const pattern of patterns) {
      if (pattern.test(line)) {
        violations.push({
          file: filePath,
          line: i + 1,
          text: line.trim()
        });
        break;
      }
    }
  }
}

if (violations.length > 0) {
  console.error('GATE FAIL: role-based authorization patterns detected');
  for (const v of violations) {
    console.error(`${v.file}:${v.line} -> ${v.text}`);
  }
  process.exit(1);
}

console.log('GATE PASS: no-role-auth');
