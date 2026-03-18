/**
 * Gate: Migration Numbering
 *
 * Enforces strict monotonic migration numbering:
 * 1. All migration files must have a 3-digit numeric prefix (NNN_)
 * 2. No two files may share the same numeric prefix
 * 3. Numbers must be sequential with no gaps
 *
 * Run: node scripts/gate-migration-numbering.mjs
 */

import { readdirSync } from 'node:fs';
import path from 'node:path';

const MIGRATIONS_DIR = path.join(process.cwd(), 'db', 'migrations');

const files = readdirSync(MIGRATIONS_DIR)
  .filter(f => f.endsWith('.sql'))
  .sort();

const violations = [];

// ── Check 1: Valid naming format (NNN_name.sql) ──────────────────────────
const PREFIX_RE = /^(\d{3})_/;
const prefixes = [];

for (const file of files) {
  const match = file.match(PREFIX_RE);
  if (!match) {
    violations.push(`Invalid format: "${file}" — must start with 3-digit prefix (e.g., 001_)`);
    continue;
  }
  prefixes.push({ num: parseInt(match[1], 10), prefix: match[1], file });
}

// ── Check 2: No duplicate prefixes ──────────────────────────────────────
const seen = new Map();
for (const { prefix, file } of prefixes) {
  if (seen.has(prefix)) {
    violations.push(`Duplicate prefix ${prefix}: "${seen.get(prefix)}" and "${file}"`);
  } else {
    seen.set(prefix, file);
  }
}

// ── Check 3: Sequential numbering (no gaps) ─────────────────────────────
if (prefixes.length > 0 && violations.length === 0) {
  const numbers = prefixes.map(p => p.num).sort((a, b) => a - b);
  const expectedStart = numbers[0]; // Should be 1 but don't force it

  for (let i = 0; i < numbers.length; i++) {
    const expected = expectedStart + i;
    if (numbers[i] !== expected) {
      violations.push(
        `Gap in numbering: expected ${String(expected).padStart(3, '0')} but got ${String(numbers[i]).padStart(3, '0')} (after ${String(numbers[i - 1] ?? 0).padStart(3, '0')})`
      );
      break; // One gap message is enough
    }
  }
}

// ── Report ───────────────────────────────────────────────────────────────
if (violations.length > 0) {
  console.error('\n✗ Migration numbering violations found:\n');
  for (const v of violations) {
    console.error(`  • ${v}`);
  }
  console.error(`\n  ${files.length} migration files checked, ${violations.length} violation(s).\n`);
  process.exit(1);
} else {
  console.log(`✓ Migration numbering OK — ${files.length} files, ${prefixes[0]?.prefix}–${prefixes[prefixes.length - 1]?.prefix}, no duplicates, no gaps.`);
}
