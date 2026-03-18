#!/usr/bin/env node
import { setTimeout as delay } from 'node:timers/promises';

const PORTALS = [
  { name: 'ARC Platform', url: 'http://localhost:3300/' },
  { name: 'ARC Admin', url: 'http://localhost:3600/' },
  { name: 'ARC Marketplace', url: 'http://localhost:3100/' },
  { name: 'ARC Marketplace • Collection', url: 'http://localhost:3100/collection' },
  { name: 'ARC Creator', url: 'http://localhost:3200/' },
  { name: 'ARC Creator • Governance', url: 'http://localhost:3200/governance' },
  { name: 'ARC Developer', url: 'http://localhost:4100/' },
  { name: 'ARC Trust/Public', url: 'http://localhost:3400/' },
  { name: 'Chroma Dashboard', url: 'http://localhost:3500/' },
  { name: 'Chroma Studio', url: 'http://localhost:3900/' },
  { name: 'Chroma Public • Book Intake', url: 'http://localhost:3900/book/intake' },
  { name: 'Eagle Portal', url: 'http://localhost:3700/' },
  { name: 'Eagle Customer • Proofs', url: 'http://localhost:3800/proofs' },
  { name: 'Eagle Public', url: 'http://localhost:4000/' },
  { name: 'Secondary Marketplace • Trading', url: 'http://localhost:3100/marketplace' },
  { name: 'Fractional Listings', url: 'http://localhost:3300/fractional-ownership' },
  { name: 'Governance + DAO', url: 'http://localhost:3300/governance' },
  { name: 'Exhibition Loans', url: 'http://localhost:3300/exhibition-loans' },
  { name: 'CMS Sessions', url: 'http://localhost:3300/cms/sessions' },
  { name: 'Chain Registry', url: 'http://localhost:3300/chain-registry' },
];

const timeout = 10_000;
const results = [];

await Promise.all(
  PORTALS.map(async (portal) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    const start = Date.now();
    try {
      const res = await fetch(portal.url, { signal: controller.signal });
      const elapsed = Date.now() - start;
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      results.push({ portal: portal.name, ok: true, elapsed });
    } catch (error) {
      const elapsed = Date.now() - start;
      results.push({ portal: portal.name, ok: false, error: (error && error.message) || 'unknown', elapsed });
    } finally {
      clearTimeout(timer);
    }
    await delay(100); // gentle pacing
  }),
);

let failed = false;
for (const entry of results) {
  if (entry.ok) {
    console.log(`✅ ${entry.portal.padEnd(18)} ${entry.elapsed}ms`);
  } else {
    console.log(`❌ ${entry.portal.padEnd(18)} ${entry.error} (${entry.elapsed}ms)`);
    failed = true;
  }
}

process.exit(failed ? 1 : 0);
