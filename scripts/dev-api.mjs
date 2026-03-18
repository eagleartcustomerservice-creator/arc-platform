#!/usr/bin/env node
/**
 * dev-api.mjs
 *
 * Start the ARC API server in development mode with:
 * - Auto-restart on file changes (via --watch)
 * - Full EFOS/RIP pipeline workers enabled (dry-run by default)
 * - Clear logging
 * - Fast startup
 *
 * Usage:
 *   npm run dev:api
 *   node scripts/dev-api.mjs
 *
 * To disable RIP dry-run (real CUPS printing):
 *   EFOS_RIP_WORKER_DRY_RUN=false npm run dev:api
 */

import { spawn } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');

console.log('🚀 Starting ARC API in development mode...\n');

// Build first, then start with watch mode
const buildProcess = spawn('npm', ['run', 'build:app'], {
  cwd: rootDir,
  stdio: 'inherit',
  shell: true,
});

buildProcess.on('exit', (code) => {
  if (code !== 0) {
    console.error('❌ Build failed. Fix errors and try again.');
    process.exit(code);
  }

  console.log('\n✅ Build complete. Starting API server with watch mode...\n');

  const apiProcess = spawn(
    'npx',
    [
      'tsx',
      '--watch',
      '--enable-source-maps',
      'dist-app/server.js',
    ],
    {
      cwd: rootDir,
      stdio: 'inherit',
      shell: false,
      env: {
        ...process.env,
        NODE_ENV: 'development',
        PORT: '3000',

        // ── EFOS / RIP workers ───────────────────────────────
        EFOS_RIP_WORKER_ENABLED:   process.env.EFOS_RIP_WORKER_ENABLED   ?? 'true',
        EFOS_RIP_WORKER_DRY_RUN:   process.env.EFOS_RIP_WORKER_DRY_RUN   ?? 'true',
        EFOS_RIP_WORKER_POLL_MS:   process.env.EFOS_RIP_WORKER_POLL_MS   ?? '5000',
        EFOS_RIP_WORKER_ID:        process.env.EFOS_RIP_WORKER_ID        ?? 'dev-rip-worker',
        EFOS_RIP_CUPS_POLL_MS:     process.env.EFOS_RIP_CUPS_POLL_MS     ?? '5000',
        EFOS_RIP_CUPS_TIMEOUT_MS:  process.env.EFOS_RIP_CUPS_TIMEOUT_MS  ?? '300000',
        DERIVATIVE_WORKER_ENABLED: process.env.DERIVATIVE_WORKER_ENABLED ?? 'true',
        TILE_WORKER_ENABLED:       process.env.TILE_WORKER_ENABLED       ?? 'true',
        PRINT_WORKER_ENABLED:      process.env.PRINT_WORKER_ENABLED      ?? 'true',
        EFOS_RESIZE_SCHEDULER_ENABLED: process.env.EFOS_RESIZE_SCHEDULER_ENABLED ?? 'true',
        TAIL_ANCHOR_SCHEDULER_ENABLED: process.env.TAIL_ANCHOR_SCHEDULER_ENABLED ?? 'true',
      },
    }
  );

  apiProcess.on('exit', (exitCode) => {
    console.log(`\n🛑 API server exited with code ${exitCode}`);
    process.exit(exitCode);
  });

  // Forward signals
  process.on('SIGINT', () => {
    console.log('\n👋 Shutting down API server...');
    apiProcess.kill('SIGINT');
  });

  process.on('SIGTERM', () => {
    apiProcess.kill('SIGTERM');
  });
});
