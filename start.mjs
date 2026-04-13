#!/usr/bin/env node
/**
 * start.mjs — ARC Platform Full Startup
 *
 * Starts everything the platform needs in the correct order:
 *   1. Ollama (phi3.5 local LLM — Cortex AI backbone)
 *   2. ARC platform (API + all 23 portals + EFOS workers)
 *   3. Auto-seeds demo data once the API is healthy (if DB is empty)
 *
 * Usage:
 *   node start.mjs
 *   npm run start:full
 *
 * Force a fresh demo dataset (wipes DB, re-seeds):
 *   RESET_DEMO=true npm run start:full
 */

import { spawn, spawnSync }                          from 'node:child_process';
import { resolve, dirname }                           from 'node:path';
import { fileURLToPath }                              from 'node:url';
import { existsSync, unlinkSync, rmSync }             from 'node:fs';
import Database                                       from 'better-sqlite3';

const __dirname   = dirname(fileURLToPath(import.meta.url));
const OLLAMA      = '/opt/homebrew/bin/ollama';
const OLLAMA_PORT = 11434;
const DB_PATH     = resolve(__dirname, 'db', 'arc.sqlite');
const API_URL     = 'http://localhost:3000';

// Minimum rows that indicate a seeded database
const SEED_THRESHOLDS = { master_assets: 5, people: 8 };

// ─── Utilities ────────────────────────────────────────────────────────────────

const wait = (ms) => new Promise(r => setTimeout(r, ms));

function log(label, msg, color = '\x1b[36m') {
  console.log(`${color}[${label}]\x1b[0m ${msg}`);
}

async function ollamaIsUp() {
  try { return (await fetch(`http://localhost:${OLLAMA_PORT}/api/tags`)).ok; }
  catch { return false; }
}

async function apiIsUp() {
  try { return (await fetch(`${API_URL}/health`)).ok; }
  catch { return false; }
}

function dbIsSeeded() {
  if (!existsSync(DB_PATH)) return false;
  try {
    const db = new Database(DB_PATH, { readonly: true });
    for (const [table, min] of Object.entries(SEED_THRESHOLDS)) {
      try {
        const { n } = db.prepare(`SELECT COUNT(*) as n FROM ${table}`).get();
        if (n < min) { db.close(); return false; }
      } catch { db.close(); return false; }
    }
    db.close();
    return true;
  } catch { return false; }
}

function runScript(script, label) {
  const result = spawnSync('node', [resolve(__dirname, 'scripts', script)], {
    cwd:   __dirname,
    stdio: 'inherit',
    env:   { ...process.env, NODE_ENV: 'development' },
  });
  if (result.status !== 0) {
    log(label, `⚠️  ${script} exited with code ${result.status} — continuing`, '\x1b[33m');
  }
}

function wipeDb() {
  for (const suffix of ['', '-shm', '-wal']) {
    try { unlinkSync(DB_PATH + suffix); } catch { /* already gone */ }
  }
}

// ─── Step 1: Ensure Ollama is running ─────────────────────────────────────────

log('Ollama', 'Checking status...');

if (await ollamaIsUp()) {
  log('Ollama', '✅ Already running on port ' + OLLAMA_PORT);
} else {
  log('Ollama', 'Starting ollama serve...');
  const ollamaProc = spawn(OLLAMA, ['serve'], { stdio: 'ignore' });

  ollamaProc.on('error', (err) => {
    console.error(`\n❌ Failed to start ollama: ${err.message}`);
    console.error('   Install with:  brew install ollama');
    process.exit(1);
  });

  let ready = false;
  for (let i = 0; i < 15; i++) {
    await wait(1000);
    if (await ollamaIsUp()) { ready = true; break; }
    process.stdout.write('.');
  }
  if (!ready) { console.error('\n❌ Ollama did not start within 15s'); process.exit(1); }
  console.log('');
  log('Ollama', '✅ Running on port ' + OLLAMA_PORT);

  process.on('exit',    () => ollamaProc.kill());
  process.on('SIGINT',  () => { ollamaProc.kill(); process.exit(0); });
  process.on('SIGTERM', () => { ollamaProc.kill(); process.exit(0); });
}

// ─── Step 2: Verify phi3.5 ────────────────────────────────────────────────────

log('Ollama', 'Verifying phi3.5...');
const listResult = spawnSync(OLLAMA, ['list'], { encoding: 'utf8' });
if (!listResult.stdout.includes('phi3.5')) {
  log('Ollama', '⬇️  Pulling phi3.5 (one-time, ~2 GB)...');
  const pull = spawnSync(OLLAMA, ['pull', 'phi3.5'], { stdio: 'inherit' });
  if (pull.status !== 0) { console.error('❌ Failed to pull phi3.5'); process.exit(1); }
}
log('Ollama', '✅ phi3.5 ready');

// ─── Step 3: Warm up phi3.5 ───────────────────────────────────────────────────

log('Ollama', 'Warming up phi3.5...');
try {
  const r = await fetch(`http://localhost:${OLLAMA_PORT}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'phi3.5', messages: [{ role: 'user', content: 'ready' }], max_tokens: 1 }),
    signal: AbortSignal.timeout(30_000),
  });
  if (r.ok) log('Ollama', '✅ phi3.5 loaded into memory');
} catch {
  log('Ollama', '⚠️  Warmup timed out — will load on first Cortex request', '\x1b[33m');
}

console.log('');

// ─── Step 4: Check sim data — wipe DB if reset needed ─────────────────────────

const forceReset  = process.env.RESET_DEMO === 'true';
const alreadySeed = dbIsSeeded();

if (forceReset) {
  log('Sim', '🔄 RESET_DEMO=true — wiping database for fresh demo data...');
  wipeDb();
  log('Sim', '✅ Database cleared — API will rebuild schema on startup');
} else if (!alreadySeed) {
  log('Sim', '📭 Database is empty — will auto-seed once API is ready');
  wipeDb(); // ensure clean slate so API runs fresh migrations
} else {
  log('Sim', '✅ Database already seeded — skipping  (RESET_DEMO=true to force refresh)');
}

const shouldSeed = forceReset || !alreadySeed;

console.log('');

// ─── Step 5: Launch ARC platform ──────────────────────────────────────────────

log('ARC', '🚀 Starting full platform (API + 23 portals + EFOS workers)...\n');

const arc = spawn('node', ['scripts/dev-all.mjs'], {
  cwd:   __dirname,
  stdio: 'inherit',
  shell: false,
});

arc.on('error', (err) => {
  console.error(`\n❌ Failed to start ARC platform: ${err.message}`);
  process.exit(1);
});

arc.on('exit', (code) => {
  log('ARC', `Stopped (exit ${code ?? 0})`);
  process.exit(code ?? 0);
});

process.on('SIGINT',  () => arc.kill('SIGINT'));
process.on('SIGTERM', () => arc.kill('SIGTERM'));

// ─── Step 6: Seed in background once API is healthy ───────────────────────────

if (shouldSeed) {
  // Don't await — runs in parallel while portals are booting
  (async () => {
    log('Sim', '⏳ Waiting for API to be ready before seeding...');

    // Poll up to 3 minutes — API build + migration can take a while on cold start
    let ready = false;
    for (let i = 0; i < 90; i++) {
      await wait(2000);
      if (await apiIsUp()) { ready = true; break; }
      if (i % 10 === 9) log('Sim', `  Still waiting for API... (${(i + 1) * 2}s)`);
    }

    if (!ready) {
      log('Sim', '⚠️  API did not become healthy in 3 min — run sim:seed manually', '\x1b[33m');
      return;
    }

    log('Sim', '🌱 API is up — seeding demo data...');
    runScript('sim-seed.mjs', 'Sim');
    runScript('sim-run.mjs',  'Sim');
    log('Sim', '✅ Demo data ready — platform is fully populated');
  })();
}
