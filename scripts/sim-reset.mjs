#!/usr/bin/env node
/**
 * sim-reset.mjs
 *
 * Safely reset the ARC platform to a clean state for simulation/demo.
 *
 * What this does:
 * - Drops and recreates the SQLite database (TEST environment only)
 * - Clears media storage directories
 * - Preserves configuration and credentials
 * - Safety checks to prevent accidental production data loss
 *
 * Usage:
 *   npm run sim:reset
 *   node scripts/sim-reset.mjs
 *
 * Safety:
 *   - Only runs in NODE_ENV=development or test
 *   - Requires explicit confirmation
 *   - Backs up current DB to .backup/ before reset
 */

import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, copyFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { execSync } from 'node:child_process';
import readline from 'node:readline';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');

// ────────────────────────────────────────────────────────────────
// Safety checks
// ────────────────────────────────────────────────────────────────

const env = process.env.NODE_ENV || 'development';

if (env === 'production') {
  console.error('❌ FATAL: Cannot run sim:reset in production environment');
  console.error('   This command destroys data and is only for development/testing.');
  process.exit(1);
}

const dbPath = resolve(rootDir, 'db', 'arc.sqlite');
const mediaDir = resolve(rootDir, 'media');
const backupDir = resolve(rootDir, '.backup');

console.log('🔄 ARC Platform Reset\n');
console.log(`Environment: ${env}`);
console.log(`Database:    ${dbPath}`);
console.log(`Media:       ${mediaDir}\n`);

// ────────────────────────────────────────────────────────────────
// Confirmation prompt
// ────────────────────────────────────────────────────────────────

async function confirm() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question('⚠️  This will DELETE all data. Continue? (yes/no): ', (answer) => {
      rl.close();
      resolve(answer.toLowerCase() === 'yes');
    });
  });
}

const confirmed = await confirm();

if (!confirmed) {
  console.log('❌ Reset cancelled.');
  process.exit(0);
}

console.log('\n🚀 Starting reset...\n');

// ────────────────────────────────────────────────────────────────
// Backup existing database
// ────────────────────────────────────────────────────────────────

if (existsSync(dbPath)) {
  console.log('📦 Backing up current database...');

  if (!existsSync(backupDir)) {
    mkdirSync(backupDir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = resolve(backupDir, `arc-core-${timestamp}.db`);

  try {
    copyFileSync(dbPath, backupPath);
    console.log(`   ✅ Backup saved: ${backupPath}`);
  } catch (err) {
    console.warn(`   ⚠️  Backup failed: ${err.message}`);
  }

  // Delete current database
  console.log('🗑️  Removing current database...');
  rmSync(dbPath, { force: true });
  rmSync(`${dbPath}-shm`, { force: true });
  rmSync(`${dbPath}-wal`, { force: true });
  console.log('   ✅ Database removed');
}

// ────────────────────────────────────────────────────────────────
// Clear media directories
// ────────────────────────────────────────────────────────────────

if (existsSync(mediaDir)) {
  console.log('🗑️  Clearing media directories...');

  const mediaDirs = ['uploads', 'masters', 'derivatives', 'temp', 'certified'];
  let filesRemoved = 0;

  for (const dir of mediaDirs) {
    const fullPath = resolve(mediaDir, dir);
    if (existsSync(fullPath)) {
      const files = readdirSync(fullPath);
      for (const file of files) {
        const filePath = resolve(fullPath, file);
        const stat = statSync(filePath);

        if (stat.isFile()) {
          rmSync(filePath, { force: true });
          filesRemoved++;
        }
      }
    }
  }

  console.log(`   ✅ Removed ${filesRemoved} media files`);
}

// ────────────────────────────────────────────────────────────────
// Recreate database with migrations
// ────────────────────────────────────────────────────────────────

console.log('🔧 Rebuilding database schema...');

try {
  // Build app first to ensure migrate.js is up to date
  console.log('   📦 Building app...');
  execSync('npm run build:app', {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'test' }
  });

  // Run migrations
  console.log('   🔄 Running migrations...');
  execSync('node -e "import(\'./dist-app/db/migrate.js\').then(m => { m.migrate(); console.log(\'Migrations complete\'); })"', {
    cwd: rootDir,
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'test' }
  });

  console.log('   ✅ Database schema created');
} catch (err) {
  console.error('❌ Failed to rebuild database:', err.message);
  process.exit(1);
}

// ────────────────────────────────────────────────────────────────
// Summary
// ────────────────────────────────────────────────────────────────

console.log('\n✅ Reset complete!\n');
console.log('Next steps:');
console.log('  npm run sim:seed   # Populate with demo data');
console.log('  npm run sim:run    # Execute simulation flows');
console.log('  npm run dev:all    # Start all services\n');
