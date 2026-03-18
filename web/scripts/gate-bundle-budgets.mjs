#!/usr/bin/env node

import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const PORTAL_BUDGETS = {
  marketplace: 140_000,
  'artist-portal': 135_000,
  admin: 130_000,
  'arc-portal': 270_000,
  'developer-portal': 120_000,
  'chroma-portal': 270_000,
  chroma: 245_000,
  'eagle-portal': 265_000,
  'public-portal': 120_000,
  'eagle-customer': 120_000,
  'eagle-public': 120_000,
  'licensing-portal': 135_000,
};

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function gzipByteSize(filePath) {
  const source = readFileSync(filePath);
  return gzipSync(source, { level: 9 }).length;
}

function collectRouteBundles(portal) {
  const nextDir = path.join(process.cwd(), portal, '.next');
  const manifestPath = path.join(nextDir, 'app-build-manifest.json');
  const manifest = readJson(manifestPath);
  const pages = manifest.pages || {};
  const routes = [];

  for (const [route, files] of Object.entries(pages)) {
    if (!route.endsWith('/page')) continue;

    const jsFiles = files.filter(file => file.endsWith('.js'));
    const gzipBytes = jsFiles.reduce((total, relativeFile) => {
      const absoluteFile = path.join(nextDir, relativeFile.replace(/^\/+/, ''));
      return total + gzipByteSize(absoluteFile);
    }, 0);

    routes.push({ route, gzipBytes });
  }

  routes.sort((a, b) => b.gzipBytes - a.gzipBytes);
  return routes;
}

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} kB`;
}

const failures = [];

for (const [portal, budget] of Object.entries(PORTAL_BUDGETS)) {
  const routes = collectRouteBundles(portal);
  if (routes.length === 0) {
    failures.push(`${portal}: no app routes found in app-build-manifest.json`);
    continue;
  }

  const heaviest = routes[0];
  const status = heaviest.gzipBytes > budget ? 'FAIL' : 'PASS';
  const top3 = routes
    .slice(0, 3)
    .map(route => `${route.route} (${formatKb(route.gzipBytes)})`)
    .join(', ');

  console.log(
    `[${status}] ${portal}: heaviest route ${heaviest.route} = ${formatKb(heaviest.gzipBytes)} (budget ${formatKb(budget)})`,
  );
  console.log(`      top routes: ${top3}`);

  if (heaviest.gzipBytes > budget) {
    failures.push(
      `${portal}: ${heaviest.route} exceeded budget by ${formatKb(heaviest.gzipBytes - budget)}`,
    );
  }
}

if (failures.length > 0) {
  console.error('\nGATE FAIL: frontend bundle budgets exceeded');
  for (const failure of failures) {
    console.error(` - ${failure}`);
  }
  process.exit(1);
}

console.log('\nGATE PASS: frontend bundle budgets');
