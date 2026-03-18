/**
 * Gate: Migration Safety Approvals (blocking)
 *
 * Validates that every destructive migration operation detected by
 * gate-migration-safety has an explicit signoff entry in:
 *   db/migrations/destructive-operations-approvals.json
 *
 * This gate fails if:
 *  - A destructive signature has no approval entry
 *  - Approval count mismatches detected occurrences
 *  - Approval entries are stale/extra (not present in current scan)
 *  - Required metadata is missing
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DESTRUCTIVE_PATTERNS, scanMigrationSafety } from './lib/migration-safety-core.mjs';

const ROOT = process.cwd();
const APPROVALS_PATH = path.join(
  ROOT,
  'db',
  'migrations',
  'destructive-operations-approvals.json',
);

function fail(message) {
  console.error(`GATE FAIL: migration-safety-approvals — ${message}`);
  process.exit(1);
}

function signature(file, label) {
  return `${file}|${label}`;
}

if (!existsSync(APPROVALS_PATH)) {
  fail(`missing approvals registry at ${APPROVALS_PATH}`);
}

let registry;
try {
  registry = JSON.parse(readFileSync(APPROVALS_PATH, 'utf8'));
} catch (error) {
  fail(`invalid JSON in approvals registry (${error instanceof Error ? error.message : String(error)})`);
}

if (!Array.isArray(registry.approvals)) {
  fail('approvals registry must include an "approvals" array');
}

const validLabels = new Set(DESTRUCTIVE_PATTERNS.map(p => p.label));
const approvalMap = new Map();
const issues = [];

for (const entry of registry.approvals) {
  const file = typeof entry.file === 'string' ? entry.file.trim() : '';
  const label = typeof entry.label === 'string' ? entry.label.trim() : '';
  const count = Number(entry.count);
  const approvedBy = typeof entry.approved_by === 'string' ? entry.approved_by.trim() : '';
  const approvedOn = typeof entry.approved_on === 'string' ? entry.approved_on.trim() : '';
  const rationale = typeof entry.rationale === 'string' ? entry.rationale.trim() : '';

  if (!file.endsWith('.sql')) {
    issues.push(`invalid approval entry file: "${file}"`);
    continue;
  }
  if (!validLabels.has(label)) {
    issues.push(`invalid approval entry label "${label}" for ${file}`);
    continue;
  }
  if (!Number.isInteger(count) || count <= 0) {
    issues.push(`invalid approval count for ${file} ${label}: ${entry.count}`);
    continue;
  }
  if (!approvedBy) {
    issues.push(`missing approved_by for ${file} ${label}`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(approvedOn)) {
    issues.push(`missing/invalid approved_on (YYYY-MM-DD) for ${file} ${label}`);
  }
  if (!rationale) {
    issues.push(`missing rationale for ${file} ${label}`);
  }

  const key = signature(file, label);
  if (approvalMap.has(key)) {
    issues.push(`duplicate approval entry for ${file} ${label}`);
    continue;
  }
  approvalMap.set(key, { count });
}

const { grouped } = scanMigrationSafety(ROOT);
const foundMap = new Map(grouped.map(item => [signature(item.file, item.label), item]));

for (const item of grouped) {
  const key = signature(item.file, item.label);
  const approval = approvalMap.get(key);
  if (!approval) {
    issues.push(`missing approval for ${item.file} ${item.label} (count=${item.count})`);
    continue;
  }
  if (approval.count !== item.count) {
    issues.push(
      `approval count mismatch for ${item.file} ${item.label}: expected ${item.count}, got ${approval.count}`,
    );
  }
}

for (const [key] of approvalMap) {
  if (!foundMap.has(key)) {
    const [file, label] = key.split('|');
    issues.push(`stale approval entry (no current destructive match): ${file} ${label}`);
  }
}

if (issues.length > 0) {
  console.error('GATE FAIL: migration-safety-approvals');
  for (const issue of issues) {
    console.error(`  • ${issue}`);
  }
  process.exit(1);
}

console.log(
  `GATE PASS: migration-safety-approvals (${grouped.length} destructive signature(s) reviewed)`,
);
