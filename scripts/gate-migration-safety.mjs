/**
 * Gate: Migration Safety
 *
 * Scans db/migrations/*.sql for destructive operations:
 *   - DROP TABLE / DROP INDEX / DROP TRIGGER / DROP VIEW
 *   - DELETE FROM (without WHERE)
 *   - TRUNCATE TABLE
 *
 * Outputs warnings for PR review (exit 0 always).
 * Existing migrations may have legitimate destructive ops.
 * Purpose: surface destructive operations so reviewers can confirm intent.
 *
 * Run: node scripts/gate-migration-safety.mjs
 */

import { scanMigrationSafety } from './lib/migration-safety-core.mjs';

const { files, findings } = scanMigrationSafety(process.cwd());

// ── Report ──────────────────────────────────────────────────────────────────

if (findings.length > 0) {
  console.log(`\n⚠  Migration safety scan — ${findings.length} destructive operation(s) found:\n`);
  for (const { file, label, match, line } of findings) {
    console.log(`  • ${file}:${line}: ${label} → "${match}"`);
  }
  console.log(`\n  ${files.length} migration files scanned.`);
  console.log(`  These are informational warnings — review each for intent.\n`);
} else {
  console.log(`✓ Migration safety scan OK — ${files.length} files, no destructive operations found.`);
}

// Always exit 0 — this gate is advisory, not blocking
process.exit(0);
