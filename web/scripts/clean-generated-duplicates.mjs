#!/usr/bin/env node

import { lstatSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const webRoot = process.cwd();
const portals = ['marketplace', 'artist-portal', 'admin', 'lab-console'];
const targetDirs = [
  ...portals.map((portal) => path.join(webRoot, portal, '.next')),
  path.join(webRoot, 'playwright-report'),
  path.join(webRoot, 'test-results'),
];

// Finder-created duplicates generally look like "foo 2", "bar 3.ts", etc.
const duplicateNamePattern = / \d+(?=(?:\.[^./\\]+)?$)/;
const removals = [];

function collect(dirPath) {
  let entries;
  try {
    entries = readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);

    if (duplicateNamePattern.test(entry.name)) {
      removals.push(fullPath);
      continue;
    }

    if (entry.isDirectory()) {
      collect(fullPath);
    }
  }
}

for (const dirPath of targetDirs) {
  collect(dirPath);
}

// Remove deepest paths first so nested duplicates are deleted safely.
removals.sort((a, b) => b.length - a.length);

for (const target of removals) {
  try {
    const stats = lstatSync(target);
    rmSync(target, { recursive: stats.isDirectory(), force: true });
  } catch {
    // Ignore races/missing files; this is best-effort cleanup.
  }
}

if (removals.length === 0) {
  console.log('No duplicate generated artifacts found.');
  process.exit(0);
}

console.log(`Removed ${removals.length} duplicate generated artifact(s).`);
for (const removed of removals) {
  console.log(`- ${path.relative(webRoot, removed)}`);
}
