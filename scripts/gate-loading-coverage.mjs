#!/usr/bin/env node
/**
 * Gate — Loading Coverage
 *
 * Ensures every Next.js page.tsx has a sibling loading.tsx.
 * This prevents flash-of-unstyled-content on slow connections.
 *
 * Usage: node scripts/gate-loading-coverage.mjs
 * Exit 0 = pass, Exit 1 = missing loading.tsx files found
 */

import { readdirSync, existsSync, statSync } from 'fs';
import { join, relative } from 'path';

const WEB_DIR = new URL('../web', import.meta.url).pathname;
const PORTALS = ['marketplace', 'admin', 'artist-portal', 'lab-console'];

/** Recursively find all page.tsx files under a directory. */
function findPages(dir) {
  const results = [];
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return results;
  }
  for (const entry of entries) {
    const full = join(dir, entry);
    let stat;
    try {
      stat = statSync(full);
    } catch {
      continue;
    }
    if (stat.isDirectory() && entry !== 'node_modules' && entry !== '.next') {
      results.push(...findPages(full));
    } else if (entry === 'page.tsx') {
      results.push(dir);
    }
  }
  return results;
}

let missing = [];

for (const portal of PORTALS) {
  const appDir = join(WEB_DIR, portal, 'app');
  if (!existsSync(appDir)) continue;

  const pageDirs = findPages(appDir);
  for (const dir of pageDirs) {
    const loadingPath = join(dir, 'loading.tsx');
    if (!existsSync(loadingPath)) {
      missing.push(relative(WEB_DIR, dir));
    }
  }
}

if (missing.length > 0) {
  console.error(`✗ ${missing.length} route(s) missing loading.tsx:\n`);
  for (const m of missing.sort()) {
    console.error(`  ${m}/loading.tsx`);
  }
  console.error('\nEvery page.tsx must have a sibling loading.tsx.');
  process.exit(1);
}

console.log(`✓ All page routes have loading.tsx (${PORTALS.length} portals scanned)`);
