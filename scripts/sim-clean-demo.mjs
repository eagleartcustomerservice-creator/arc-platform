#!/usr/bin/env node
/**
 * sim-clean-demo.mjs
 *
 * Clean demo/simulation data from the database without full reset.
 * Enables idempotent simulation runs by removing only demo-generated records.
 *
 * This script deletes:
 * - Demo artists (artist-1 through artist-5)
 * - Demo customers (customer-1 through customer-30)
 * - All artworks created by demo artists
 * - All tokens, listings, and orders related to demo data
 * - Demo print partners (except Eagle Fine Art Lab)
 *
 * This script preserves:
 * - Database schema and migrations
 * - System configuration
 * - Real user data (if any)
 * - Eagle Fine Art Lab (system provider)
 *
 * Usage:
 *   npm run sim:clean-demo
 *   node scripts/sim-clean-demo.mjs
 *
 * Safety:
 *   - Only runs in development or test environments
 *   - Uses transactions for atomic cleanup
 *   - Respects foreign key constraints
 */

import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');

const env = process.env.NODE_ENV || 'development';

// ────────────────────────────────────────────────────────────────
// Safety checks
// ────────────────────────────────────────────────────────────────

if (env === 'production') {
  console.error('❌ FATAL: Cannot run sim:clean-demo in production environment');
  process.exit(1);
}

console.log('🧹 ARC Platform - Clean Demo Data\n');
console.log(`Environment: ${env}`);

const dbPath = resolve(rootDir, 'db', 'arc.sqlite');
console.log(`Database:    ${dbPath}\n`);

// ────────────────────────────────────────────────────────────────
// Database connection
// ────────────────────────────────────────────────────────────────

const db = new Database(dbPath);
db.pragma('foreign_keys = ON'); // Ensure referential integrity

// ────────────────────────────────────────────────────────────────
// Cleanup functions
// ────────────────────────────────────────────────────────────────

/**
 * Delete all data created by demo simulation
 */
function cleanDemoData() {
  console.log('🗑️  Deleting demo data...\n');

  const cleanup = db.transaction(() => {
    let deletedCount = 0;

    // 1. Delete orders placed by demo customers
    const ordersDeleted = db.prepare(`
      DELETE FROM orders
      WHERE customer_person_id IN (
        SELECT person_id FROM people
        WHERE person_id LIKE 'customer-%'
      )
    `).run();
    console.log(`   Deleted ${ordersDeleted.changes} demo orders`);
    deletedCount += ordersDeleted.changes;

    // 2. Delete marketplace listings for demo artworks
    const listingsDeleted = db.prepare(`
      DELETE FROM marketplace_listings
      WHERE token_id IN (
        SELECT token_id FROM tokens
        WHERE master_id IN (
          SELECT master_id FROM master_assets
          WHERE creator_person_id LIKE 'artist-%'
        )
      )
    `).run();
    console.log(`   Deleted ${listingsDeleted.changes} demo listings`);
    deletedCount += listingsDeleted.changes;

    // 3. Delete price history for demo listings
    const priceHistoryDeleted = db.prepare(`
      DELETE FROM price_history
      WHERE listing_id NOT IN (
        SELECT listing_id FROM marketplace_listings
      )
    `).run();
    console.log(`   Deleted ${priceHistoryDeleted.changes} price history records`);
    deletedCount += priceHistoryDeleted.changes;

    // 4. Delete tokens (editions) created from demo artworks
    const tokensDeleted = db.prepare(`
      DELETE FROM tokens
      WHERE master_id IN (
        SELECT master_id FROM master_assets
        WHERE creator_person_id LIKE 'artist-%'
      )
    `).run();
    console.log(`   Deleted ${tokensDeleted.changes} demo tokens`);
    deletedCount += tokensDeleted.changes;

    // 5. Delete master artworks created by demo artists
    const artworksDeleted = db.prepare(`
      DELETE FROM master_assets
      WHERE creator_person_id LIKE 'artist-%'
    `).run();
    console.log(`   Deleted ${artworksDeleted.changes} demo artworks`);
    deletedCount += artworksDeleted.changes;

    // 6. Delete demo print partners (preserve Eagle Fine Art Lab)
    const partnersDeleted = db.prepare(`
      DELETE FROM print_partners
      WHERE provider_id != 'eagle-fine-art-lab'
      AND provider_id LIKE '%demo%' OR provider_id LIKE '%simulated%'
    `).run();
    console.log(`   Deleted ${partnersDeleted.changes} demo print partners`);
    deletedCount += partnersDeleted.changes;

    // 7. Delete demo customers
    const customersDeleted = db.prepare(`
      DELETE FROM people
      WHERE person_id LIKE 'customer-%'
    `).run();
    console.log(`   Deleted ${customersDeleted.changes} demo customers`);
    deletedCount += customersDeleted.changes;

    // 8. Delete demo artists
    const artistsDeleted = db.prepare(`
      DELETE FROM people
      WHERE person_id LIKE 'artist-%'
    `).run();
    console.log(`   Deleted ${artistsDeleted.changes} demo artists`);
    deletedCount += artistsDeleted.changes;

    console.log(`\n   ✅ Total records deleted: ${deletedCount}`);

    return deletedCount;
  });

  // Execute transaction
  const totalDeleted = cleanup();

  return totalDeleted;
}

/**
 * Verify database integrity after cleanup
 */
function verifyIntegrity() {
  console.log('\n🔍 Verifying database integrity...');

  try {
    // Run PRAGMA integrity_check
    const integrityResult = db.prepare('PRAGMA integrity_check').all();
    if (integrityResult[0].integrity_check === 'ok') {
      console.log('   ✅ Database integrity verified');
      return true;
    } else {
      console.error('   ❌ Database integrity check failed:', integrityResult);
      return false;
    }
  } catch (error) {
    console.error('   ❌ Integrity check error:', error.message);
    return false;
  }
}

/**
 * Display summary of remaining data
 */
function displaySummary() {
  console.log('\n📊 Database Summary:\n');

  const artists = db.prepare('SELECT COUNT(*) as count FROM people WHERE identity_type = ?').get('artist');
  const customers = db.prepare('SELECT COUNT(*) as count FROM people WHERE identity_type = ?').get('collector');
  const artworks = db.prepare('SELECT COUNT(*) as count FROM master_assets').get();
  const tokens = db.prepare('SELECT COUNT(*) as count FROM tokens').get();
  const listings = db.prepare('SELECT COUNT(*) as count FROM marketplace_listings').get();
  const orders = db.prepare('SELECT COUNT(*) as count FROM orders').get();

  console.log(`   Artists:          ${artists.count}`);
  console.log(`   Customers:        ${customers.count}`);
  console.log(`   Master Artworks:  ${artworks.count}`);
  console.log(`   Tokens:           ${tokens.count}`);
  console.log(`   Listings:         ${listings.count}`);
  console.log(`   Orders:           ${orders.count}`);
}

// ────────────────────────────────────────────────────────────────
// Main execution
// ────────────────────────────────────────────────────────────────

try {
  const totalDeleted = cleanDemoData();

  if (totalDeleted > 0) {
    const integrityOk = verifyIntegrity();

    if (!integrityOk) {
      console.error('\n❌ Database integrity check failed after cleanup!');
      console.error('   Database may be in an inconsistent state.');
      process.exit(1);
    }

    displaySummary();

    console.log('\n✅ Demo data cleaned successfully!\n');
    console.log('Next steps:');
    console.log('  npm run sim:seed    # Re-populate demo data');
    console.log('  npm run sim:run     # Run simulation');
    console.log('  npm run sim:report  # Generate report\n');
  } else {
    console.log('\n✨ No demo data found to clean.\n');
    console.log('Database is already clean or never had demo data.');
  }

  db.close();
  process.exit(0);
} catch (error) {
  console.error('\n❌ Cleanup failed:', error.message);
  console.error(error.stack);

  db.close();
  process.exit(1);
}
