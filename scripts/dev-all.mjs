#!/usr/bin/env node
/**
 * dev-all.mjs — ARC Platform Full Power-Up
 *
 * What this does:
 *   1. Kills any stale processes squatting on our ports (prevents EADDRINUSE)
 *   2. Builds the API (TypeScript → dist-app/)
 *   3. Launches all services in parallel with color-coded output
 *   4. Opens browser tabs after 12s boot window
 *
 * Services:
 *   [API]       http://localhost:3000  — Fastify backend (hot-reload via --watch)
 *   [Market]    http://localhost:3100  — web/marketplace
 *   [Artist]    http://localhost:3200  — web/artist-portal
 *   [ARC]       http://localhost:3300  — web/arc-portal      (verification + licensing)
 *   [Public]    http://localhost:3400  — web/public-portal   (public-facing portal)
 *   [Admin]     http://localhost:3600  — web/admin            (EFOS admin operations)
 *   [Developer] http://localhost:4100  — web/developer-portal (developer docs + API console)
 *   [Chroma]    http://localhost:3500  — web/chroma-portal   (digital capture studio)
 *   [ChromaPub] http://localhost:3900  — web/chroma          (public storefront)
 *   [Eagle]     http://localhost:3700  — web/eagle-portal    (fulfillment + production)
 *   [EagleCust] http://localhost:3800  — web/eagle-customer  (eagle customer portal)
 *   [EaglePub]  http://localhost:4000  — web/eagle-public    (public print studio storefront)
 *   [Licensing] http://localhost:4200  — web/licensing-portal (public licensing portal)
 *   [Cortex]   http://localhost:3950  — web/cortex-dashboard (Cortex control dashboard)
 *   [CortexAI] http://localhost:3960  — web/cortex           (Cortex AI chat portal)
 *   [CortexLab] http://localhost:3965 — web/cortex-lab      (Cortex AI experimental)
 *   [Exchange] http://localhost:4300  — web/gallery-exchange (fractional art trading)
 *   [ArcExch]  http://localhost:4400  — web/arc-exchange     (public art marketplace)
 *   [Hub]      http://localhost:3050  — web/arc-hub          (ARC Hub dashboard)
 *   [Community] http://localhost:3055 — web/arc-community    (ARC Community portal)
 *   [PlatDocs]  http://localhost:4041  — scripts/serve-docs.mjs (Platform Intelligence Portal)
 *
 * EFOS Workers (enabled automatically):
 *   - Anchor confirm (15s poll), Anchor supervisor v2 (30s)
 *   - FX ingest (60s), FX dual ingest (60s)
 *   - Transaction receipt (20s), Tail anchor scheduler (60s)
 *   - EFOS resize scheduler (2s poll)
 *   - EFOS RIP worker (5s poll, dry-run in dev)
 *   - Derivative, tile, and print-derivative workers
 *   - SLA evaluator (per DB config)
 *
 * Usage:
 *   npm run dev          (from arc-core/)
 *   npm run dev:all      (same)
 *   node scripts/dev-all.mjs
 *
 * NOTE: Next.js 15 dev compiles on the first browser request.
 * The portal will appear to hang for ~10-30s on first load — this is normal.
 * Subsequent loads are instant.
 */

import { spawn, execSync, spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);
const rootDir    = resolve(__dirname, '..');
const webDir     = resolve(rootDir, 'web');

// All ports we own — kill anything holding these before we start
const OUR_PORTS = [3000, 3050, 3055, 3100, 3200, 3300, 3400, 3500, 3510, 3600, 3700, 3800, 3850, 3900, 3950, 3960, 3965, 4000, 4041, 4100, 4200, 4300, 4400, 4500];

// ─── Step 1: Kill stale processes and wait for ports to free ─────────────────
console.log('🔪 Clearing any stale processes on ports:', OUR_PORTS.join(', '));
let killedAny = false;
for (const port of OUR_PORTS) {
  try {
    const result = spawnSync('lsof', ['-ti', `:${port}`], { encoding: 'utf8' });
    const pids = result.stdout.split('\n').map(p => p.trim()).filter(Boolean);
    for (const pid of pids) {
      try {
        process.kill(Number(pid), 'SIGTERM');
        killedAny = true;
      } catch { /* Already gone */ }
    }
    if (pids.length > 0) {
      // Give SIGTERM a moment, then SIGKILL stragglers
      await new Promise(r => setTimeout(r, 500));
      for (const pid of pids) {
        try { process.kill(Number(pid), 'SIGKILL'); } catch { /* Already gone */ }
      }
      console.log(`  ✅ Killed ${pids.length} process(es) on :${port}`);
    }
  } catch {
    // lsof returned nothing — port is free
  }
}
if (!killedAny) console.log('  ✅ All ports already clear');

// Wait for OS to fully release sockets, then verify critical port 3000 is free
if (killedAny) {
  console.log('  ⏳ Waiting for ports to release...');
  for (let attempt = 0; attempt < 10; attempt++) {
    await new Promise(r => setTimeout(r, 1000));
    const check = spawnSync('lsof', ['-ti', ':3000'], { encoding: 'utf8' });
    if (!check.stdout.trim()) break;
    if (attempt === 9) {
      console.error('  ⚠️  Port 3000 still occupied after 10s — force-killing remaining PIDs');
      const remaining = check.stdout.split('\n').map(p => p.trim()).filter(Boolean);
      for (const pid of remaining) {
        try { process.kill(Number(pid), 'SIGKILL'); } catch { /* noop */ }
      }
      await new Promise(r => setTimeout(r, 1000));
    }
  }
}
console.log('');

// ─── Step 2: Build API ───────────────────────────────────────────────────────
console.log('📦 Building API (TypeScript → dist-app/)...');
const buildResult = spawnSync('npm', ['run', 'build:app'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: true,
});
if (buildResult.status !== 0) {
  console.error('\n❌ API build failed. Fix TypeScript errors and try again.');
  process.exit(buildResult.status ?? 1);
}
console.log('\n✅ API built.\n');

// ─── Step 3: Launch everything ───────────────────────────────────────────────
const URLS = [
  { name: 'API',       url: 'http://localhost:3000' },
  { name: 'Market',    url: 'http://localhost:3100' },
  { name: 'Artist',    url: 'http://localhost:3200' },
  { name: 'ARC',       url: 'http://localhost:3300' },
  { name: 'Public',    url: 'http://localhost:3400' },
  { name: 'Admin',     url: 'http://localhost:3600' },
  { name: 'Developer', url: 'http://localhost:4100' },
  { name: 'Chroma',    url: 'http://localhost:3500' },
  { name: 'ChromaPub', url: 'http://localhost:3900' },
  { name: 'Eagle',     url: 'http://localhost:3700' },
  { name: 'EagleCust', url: 'http://localhost:3800' },
  { name: 'EaglePub',  url: 'http://localhost:4000' },
  { name: 'EagleMrch', url: 'http://localhost:3850' },
  { name: 'Licensing', url: 'http://localhost:4200' },
  { name: 'Cortex',   url: 'http://localhost:3950' },
  { name: 'CortexAI', url: 'http://localhost:3960' },
  { name: 'CortexLab', url: 'http://localhost:3965' },
  { name: 'Chroma-MA', url: 'http://localhost:3510' },
  { name: 'PlatDocs',  url: 'http://localhost:4041' },
  { name: 'Docs',      url: 'http://localhost:4500' },
  { name: 'Exchange', url: 'http://localhost:4300' },
  { name: 'ArcExch',  url: 'http://localhost:4400' },
  { name: 'Hub',       url: 'http://localhost:3050' },
  { name: 'Community', url: 'http://localhost:3055' },
];

console.log('🚀 Starting all ARC services:\n');
for (const { name, url } of URLS) {
  const pad = ' '.repeat(Math.max(0, 10 - name.length));
  console.log(`  [${name}]${pad}→  ${url}`);
}
console.log('');
console.log('⚡ Next.js portals compile on first browser request — first load takes 10-30s.');
console.log('   Subsequent loads are instant.\n');

// Show EFOS worker status
console.log('🔧 EFOS Workers:');
const efosStatus = [
  ['RIP Worker',     process.env.EFOS_RIP_WORKER_ENABLED   ?? 'true', process.env.EFOS_RIP_WORKER_DRY_RUN ?? 'true'],
  ['Derivative',     process.env.DERIVATIVE_WORKER_ENABLED ?? 'true', null],
  ['Tile',           process.env.TILE_WORKER_ENABLED       ?? 'true', null],
  ['Print Deriv',    process.env.PRINT_WORKER_ENABLED      ?? 'true', null],
  ['Resize Sched',   process.env.EFOS_RESIZE_SCHEDULER_ENABLED ?? 'true', null],
  ['Tail Anchor',    process.env.TAIL_ANCHOR_SCHEDULER_ENABLED ?? 'true', null],
];
for (const [name, enabled, dryRun] of efosStatus) {
  const pad = ' '.repeat(Math.max(0, 14 - name.length));
  const flag = enabled === 'true' ? '✅' : '⬚ ';
  const dry  = dryRun === 'true' ? ' (dry-run)' : '';
  console.log(`  ${flag} ${name}${pad}${dry}`);
}
console.log('');

// concurrently lives in web/node_modules (not root node_modules)
const concurrentlyBin = resolve(webDir, 'node_modules', '.bin', 'concurrently');

// KEY DESIGN DECISIONS:
//   • cwd = webDir   → npm -w <workspace> commands require this
//   • shell = false  → each array element is ONE complete command string,
//                       passed directly to concurrently which spawns via sh -c internally
//   • API uses "cd <rootDir> && node ..." because the API needs rootDir as its cwd
//     (for db/migrations and db/arc.sqlite path resolution)
// @arc/shared exports raw .ts files — tsx is required to resolve them at runtime
const apiCommand = process.env.ARC_API_WATCH !== 'false'
  ? `cd "${rootDir}" && PORT=3000 npx tsx --watch --enable-source-maps dist-app/server.js`
  : `cd "${rootDir}" && PORT=3000 npx tsx --enable-source-maps dist-app/server.js`;

const commands = [
  apiCommand,
  'npm -w marketplace run dev',
  'npm -w artist-portal run dev',
  'npm -w arc-portal run dev',
  'npm -w admin run dev',
  'npm -w developer-portal run dev',
  'npm -w public-portal run dev',
  'npm -w chroma-portal run dev',
  'npm -w chroma run dev',
  'npm -w eagle-portal run dev',
  'npm -w eagle-customer run dev',
  'npm -w eagle-public run dev',
  'npm -w eagle-merch run dev',
  'npm -w licensing-portal run dev',
  'npm -w cortex-dashboard run dev',
  'npm -w cortex run dev',
  'npm -w cortex-lab run dev',
  'npm -w gallery-exchange run dev',
  'npm -w arc-exchange run dev',
  'npm -w arc-hub run dev',
  'npm -w arc-community run dev',
  'npm -w chroma-artist-portal run dev',
  `node "${rootDir}/scripts/serve-docs.mjs"`,
  'npm -w docs run dev',
];

const services = spawn(
  concurrentlyBin,
  [
    '--prefix',        '[{name}]',
    '--names',         'API,Market,Artist,ARC,Admin,Developer,Public,Chroma,ChromaPub,Eagle,EagleCust,EaglePub,EagleMrch,Licensing,Cortex,CortexAI,CortexLab,Exchange,ArcExch,Hub,Community,Chroma-MA,PlatDocs,Docs',
    '--prefix-colors', 'cyan,blue,green,yellow,red,#06d6a0,gray,magenta,cyanBright,white,#f59e0b,#ff6b35,#f77f00,#b17ce3,#00d4ff,#22d3ee,#a855f7,#10b981,#34d399,#f472b6,#fb923c,#e879f9,#818cf8,#facc15',
    ...commands,   // each element = one complete command (not split on spaces)
  ],
  {
    cwd:   webDir,   // ← npm workspace commands require cwd=webDir
    stdio: 'inherit',
    shell: false,    // ← false: pass args array directly; concurrently runs each via sh -c
    env: {
      ...process.env,
      NODE_ENV:                'development',
      NEXT_PUBLIC_API_URL:     'http://localhost:3000',
      NEXT_TELEMETRY_DISABLED: '1',

      // ── EFOS / RIP workers ───────────────────────────────────
      // Enable the full EFOS pipeline in dev (dry-run by default)
      EFOS_RIP_WORKER_ENABLED:   process.env.EFOS_RIP_WORKER_ENABLED   ?? 'true',
      EFOS_RIP_WORKER_DRY_RUN:   process.env.EFOS_RIP_WORKER_DRY_RUN   ?? 'true',
      EFOS_RIP_WORKER_POLL_MS:   process.env.EFOS_RIP_WORKER_POLL_MS   ?? '5000',
      EFOS_RIP_WORKER_ID:        process.env.EFOS_RIP_WORKER_ID        ?? 'dev-rip-worker',
      EFOS_RIP_CUPS_POLL_MS:     process.env.EFOS_RIP_CUPS_POLL_MS     ?? '5000',
      EFOS_RIP_CUPS_TIMEOUT_MS:  process.env.EFOS_RIP_CUPS_TIMEOUT_MS  ?? '300000',

      // ── Derivative / tile / print workers ─────────────────────
      DERIVATIVE_WORKER_ENABLED: process.env.DERIVATIVE_WORKER_ENABLED ?? 'true',
      TILE_WORKER_ENABLED:       process.env.TILE_WORKER_ENABLED       ?? 'true',
      PRINT_WORKER_ENABLED:      process.env.PRINT_WORKER_ENABLED      ?? 'true',

      // ── Resize scheduler (already on by default, explicit here) ─
      EFOS_RESIZE_SCHEDULER_ENABLED: process.env.EFOS_RESIZE_SCHEDULER_ENABLED ?? 'true',

      // ── Tail anchor scheduler ──────────────────────────────────
      TAIL_ANCHOR_SCHEDULER_ENABLED: process.env.TAIL_ANCHOR_SCHEDULER_ENABLED ?? 'true',
    },
  },
);

services.on('error', (err) => {
  console.error('\n❌ Failed to launch services:', err.message);
  process.exit(1);
});

services.on('exit', (code) => {
  console.log(`\n🛑 All services stopped (exit ${code ?? 0})`);
  process.exit(code ?? 0);
});

// Graceful Ctrl-C / SIGTERM
const shutdown = (sig) => {
  console.log(`\n👋 ${sig} — shutting down all services...`);
  services.kill(sig);
};
process.on('SIGINT',  () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// Open browser tabs after 12s — enough for API and portals to bind their ports
setTimeout(() => {
  console.log('\n🌐 Opening browser tabs...');
  for (const { url } of URLS) {
    try { execSync(`open "${url}"`, { stdio: 'ignore' }); } catch { /* non-fatal */ }
  }
}, 12_000);
