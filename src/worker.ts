#!/usr/bin/env node
/**
 * Standalone Analyze Worker Entrypoint
 *
 * Runs independently of the API server. Polls derivative_job_queue for
 * pending analyze/plan/render/validate jobs and processes them sequentially.
 *
 * Usage:
 *   node dist-app/worker.js
 *   NODE_ENV=production node dist-app/worker.js
 *
 * Environment:
 *   DB_PATH                     - SQLite database path (default: db/arc.db)
 *   DERIVATIVE_WORKER_ENABLED   - 'false' to disable (default: enabled)
 *   DERIVATIVE_WORKER_POLL_MS   - Poll interval in ms (default: 10000)
 *   DERIVATIVE_WORKER_BATCH_SIZE - Jobs per tick (default: 5)
 *   OBJECT_STORAGE_PROVIDER     - 'local' or 's3' (default: local)
 *   UPLOADS_DIR                 - Local upload directory (default: uploads/)
 */

import { DerivativeWorker } from './jobs/derivativeWorker.js';
import { migrate } from './db/migrate.js';

/* ── Logger ───────────────────────────────────────────────────── */

const log = {
  info: (obj: any, msg?: string) => {
    const ts = new Date().toISOString();
    if (typeof obj === 'string') {
      console.log(`${ts} [INFO] ${obj}`);
    } else {
      console.log(`${ts} [INFO] ${msg || ''}`, JSON.stringify(obj));
    }
  },
  warn: (obj: any, msg?: string) => {
    const ts = new Date().toISOString();
    if (typeof obj === 'string') {
      console.warn(`${ts} [WARN] ${obj}`);
    } else {
      console.warn(`${ts} [WARN] ${msg || ''}`, JSON.stringify(obj));
    }
  },
  error: (obj: any, msg?: string) => {
    const ts = new Date().toISOString();
    if (typeof obj === 'string') {
      console.error(`${ts} [ERROR] ${obj}`);
    } else {
      console.error(`${ts} [ERROR] ${msg || ''}`, JSON.stringify(obj));
    }
  },
};

/* ── Main ─────────────────────────────────────────────────────── */

async function main() {
  log.info('Analyze Worker starting...');

  // 1. Check env gate
  if (!DerivativeWorker.isEnabledByEnv()) {
    log.info('DERIVATIVE_WORKER_ENABLED=false — exiting');
    process.exit(0);
  }

  // 2. Initialize DB (run pending migrations)
  let db: any;
  try {
    db = migrate();
    log.info(`Database initialized (${process.env.DB_PATH || 'in-memory'})`);
  } catch (err: any) {
    log.error({ error: err.message }, 'Failed to initialize database');
    process.exit(1);
  }

  // 3. Start worker
  const worker = new DerivativeWorker(db, log);
  worker.start();

  log.info({
    poll_ms: parseInt(process.env.DERIVATIVE_WORKER_POLL_MS || '10000', 10),
    batch_size: parseInt(process.env.DERIVATIVE_WORKER_BATCH_SIZE || '5', 10),
    pid: process.pid,
  }, 'Analyze Worker running');

  // 4. Graceful shutdown
  const shutdown = (signal: string) => {
    log.info(`Received ${signal}, shutting down...`);
    worker.stop();
    if (db && typeof db.close === 'function') {
      db.close();
    }
    log.info('Analyze Worker stopped cleanly');
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  // Keep process alive
  process.stdin.resume();
}

main().catch((err) => {
  log.error({ error: err.message }, 'Fatal error in Analyze Worker');
  process.exit(1);
});
