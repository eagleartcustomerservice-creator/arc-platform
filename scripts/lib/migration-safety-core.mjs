import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const DESTRUCTIVE_PATTERNS = [
  { pattern: /\bDROP\s+TABLE\b/gi, label: 'DROP TABLE' },
  { pattern: /\bDROP\s+INDEX\b/gi, label: 'DROP INDEX' },
  { pattern: /\bDROP\s+TRIGGER\b/gi, label: 'DROP TRIGGER' },
  { pattern: /\bDROP\s+VIEW\b/gi, label: 'DROP VIEW' },
  { pattern: /\bDELETE\s+FROM\s+\w+\s*;/gi, label: 'DELETE FROM (no WHERE)' },
  { pattern: /\bTRUNCATE\b/gi, label: 'TRUNCATE' },
];

function getLineNumber(content, index) {
  return content.slice(0, index).split('\n').length;
}

export function scanMigrationSafety(rootDir = process.cwd()) {
  const migrationsDir = path.join(rootDir, 'db', 'migrations');
  const files = readdirSync(migrationsDir)
    .filter(f => f.endsWith('.sql'))
    .sort();

  const findings = [];
  const signatureCounts = new Map();

  for (const file of files) {
    const content = readFileSync(path.join(migrationsDir, file), 'utf8');

    for (const { pattern, label } of DESTRUCTIVE_PATTERNS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(content)) !== null) {
        const normalizedMatch = match[0].trim();
        findings.push({
          file,
          label,
          match: normalizedMatch,
          line: getLineNumber(content, match.index),
        });

        const key = `${file}|${label}`;
        signatureCounts.set(key, (signatureCounts.get(key) ?? 0) + 1);
      }
    }
  }

  const grouped = [...signatureCounts.entries()]
    .map(([key, count]) => {
      const [file, label] = key.split('|');
      return { file, label, count };
    })
    .sort((a, b) => `${a.file}|${a.label}`.localeCompare(`${b.file}|${b.label}`));

  return { files, findings, grouped };
}
