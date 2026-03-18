import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC_DIR = path.join(process.cwd(), 'src');
const ALLOWLIST = new Set([
  path.join(SRC_DIR, 'auth', 'plugin.ts'),
  path.join(SRC_DIR, 'middleware', 'security.ts')
]);

const HEADER_NAMES = [
  'authorization',
  'x-actor-id',
  'x-roles',
  'x-role',
  'x-permissions',
  'x-scope',
  'x-actor-roles',
  'x-actor',
  'x-user-id',
  'x-user',
  'x-admin',
  'x-authz'
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const patterns = [];
for (const header of HEADER_NAMES) {
  const escaped = escapeRegExp(header);
  patterns.push({
    header,
    regex: new RegExp(`headers\\s*\\[\\s*['"]${escaped}['"]\\s*\\]`, 'i')
  });
}
patterns.push({
  header: 'authorization',
  regex: /headers\s*\.\s*authorization\b/i
});
patterns.push({
  header: 'authorization',
  regex: /\{\s*[^}]*authorization[^}]*\}\s*=\s*[^;]*headers/i
});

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
      if (pattern.regex.test(line)) {
        violations.push({
          file: filePath,
          line: i + 1,
          header: pattern.header,
          text: line.trim()
        });
      }
    }
  }
}

if (violations.length > 0) {
  console.error('GATE FAIL: identity headers used outside boundary strip');
  for (const v of violations) {
    console.error(`${v.file}:${v.line} -> ${v.header} -> ${v.text}`);
  }
  process.exit(1);
}

console.log('GATE PASS: no-identity-headers');
